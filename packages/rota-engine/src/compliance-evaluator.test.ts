import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateAssignmentCompliance } from "./compliance-evaluator";
import type { CandidateStaffInput } from "./types";
import { resolveShiftWindowUtc } from "./uk-time";

function makeCompliantStaff(
  overrides: Partial<CandidateStaffInput> = {},
): CandidateStaffInput {
  return {
    userId: "staff-1",
    fullName: "Alice Nurse",
    nmcPin: "14B0231E",
    nmcPinExpiry: new Date("2028-01-01T00:00:00.000Z"),
    wtrOptOut: false,
    contractedHoursPerWeek: 37.5,
    rightToWork: {
      rtwStatus: "Verified",
      expiryDate: new Date("2028-01-01T00:00:00.000Z"),
      maxHoursPerWeek: null,
    },
    dbsCheck: {
      status: "Clear",
      expiryDate: new Date("2028-01-01T00:00:00.000Z"),
    },
    certifications: [
      {
        name: "Medication Administration",
        skills: ["PEG Feeding", "Epilepsy Buccal Midazolam"],
        status: "Valid",
        expiryDate: new Date("2028-01-01T00:00:00.000Z"),
      },
    ],
    trainings: [
      {
        type: "Safeguarding Adults Level 2",
        expiryDate: new Date("2028-01-01T00:00:00.000Z"),
      },
    ],
    leaves: [],
    availabilities: [],
    existingShifts: [],
    ...overrides,
  };
}

describe("evaluateAssignmentCompliance 3-tier CQC Reg 18 engine", () => {
  const refNow = new Date("2026-07-01T09:00:00.000Z");

  it("blocks overlapping shifts even when existing shift has NULL careType (fixes SQL NULL bug)", () => {
    const win = resolveShiftWindowUtc("2026-07-15", "08:00", "20:00");
    const staff = makeCompliantStaff({
      existingShifts: [
        {
          shiftId: "existing-null-care",
          startTime: win.startTime,
          endTime: win.endTime,
          careType: null,
          shiftCategory: null,
          status: "Published",
        },
      ],
    });
    const res = evaluateAssignmentCompliance({
      staff,
      slot: {
        startTime: resolveShiftWindowUtc("2026-07-15", "14:00", "22:00").startTime,
        endTime: resolveShiftWindowUtc("2026-07-15", "14:00", "22:00").endTime,
        shiftCategory: "SharedCore",
      },
      referenceNow: refNow,
    });
    assert.equal(res.allowed, false);
    assert.ok(res.hardBlocks.some((f) => f.code === "SHIFT_OVERLAP"));
  });

  it("blocks 1-day UK approved leave and partial-day approved leave clashes", () => {
    const shift = resolveShiftWindowUtc("2026-07-15", "08:00", "16:00");
    const fullDayRes = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({
        leaves: [
          {
            id: "lv-1",
            status: "Approved",
            startDate: new Date("2026-07-15T00:00:00.000Z"),
            endDate: new Date("2026-07-15T00:00:00.000Z"),
          },
        ],
      }),
      slot: { startTime: shift.startTime, endTime: shift.endTime, shiftCategory: "SharedCore" },
      referenceNow: refNow,
    });
    assert.equal(fullDayRes.allowed, false);
    assert.ok(fullDayRes.hardBlocks.some((f) => f.code === "APPROVED_LEAVE_CLASH"));

    const partialNoClash = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({
        leaves: [
          {
            id: "lv-2",
            status: "Approved",
            startDate: new Date("2026-07-15T00:00:00.000Z"),
            endDate: new Date("2026-07-15T00:00:00.000Z"),
            isPartialDay: true,
            startTime: resolveShiftWindowUtc("2026-07-15", "17:00", "21:00").startTime,
            endTime: resolveShiftWindowUtc("2026-07-15", "17:00", "21:00").endTime,
          },
        ],
      }),
      slot: { startTime: shift.startTime, endTime: shift.endTime, shiftCategory: "SharedCore" },
      referenceNow: refNow,
    });
    assert.equal(partialNoClash.allowed, true);
  });

  it("enforces Student Visa 20h weekly cap as HardBlock", () => {
    const mon = resolveShiftWindowUtc("2026-07-13", "08:00", "16:00"); // 8h
    const tue = resolveShiftWindowUtc("2026-07-14", "08:00", "16:00"); // 8h -> 16h total
    const wed = resolveShiftWindowUtc("2026-07-15", "08:00", "14:00"); // +6h = 22h > 20h
    const staff = makeCompliantStaff({
      rightToWork: {
        rtwStatus: "Verified",
        expiryDate: new Date("2028-01-01T00:00:00.000Z"),
        maxHoursPerWeek: 20,
      },
      existingShifts: [
        { shiftId: "s1", startTime: mon.startTime, endTime: mon.endTime, shiftCategory: "SharedCore" },
        { shiftId: "s2", startTime: tue.startTime, endTime: tue.endTime, shiftCategory: "SharedCore" },
      ],
    });
    const overCap = evaluateAssignmentCompliance({
      staff,
      slot: { startTime: wed.startTime, endTime: wed.endTime, shiftCategory: "SharedCore" },
      referenceNow: refNow,
    });
    assert.equal(overCap.allowed, false);
    assert.ok(overCap.hardBlocks.some((f) => f.code === "VISA_WEEKLY_HOUR_CAP"));

    const wed4h = resolveShiftWindowUtc("2026-07-15", "08:00", "12:00"); // +4h = 20h OK
    const withinCap = evaluateAssignmentCompliance({
      staff,
      slot: { startTime: wed4h.startTime, endTime: wed4h.endTime, shiftCategory: "SharedCore" },
      referenceNow: refNow,
    });
    assert.equal(withinCap.allowed, true);
  });

  it("enforces NMC PIN format and expiry on RN slots as HardBlock", () => {
    const shift = resolveShiftWindowUtc("2026-07-15", "08:00", "20:00");
    const badPin = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({ nmcPin: "INVALID" }),
      slot: {
        startTime: shift.startTime,
        endTime: shift.endTime,
        operationalRole: "NurseInCharge",
        requiresNmcPin: true,
      },
      referenceNow: refNow,
    });
    assert.equal(badPin.allowed, false);
    assert.ok(badPin.hardBlocks.some((f) => f.code === "NMC_PIN_MISSING_OR_EXPIRED"));

    const expiredPin = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({ nmcPinExpiry: new Date("2026-07-10T00:00:00.000Z") }),
      slot: {
        startTime: shift.startTime,
        endTime: shift.endTime,
        operationalRole: "RegisteredNurse",
      },
      referenceNow: refNow,
    });
    assert.equal(expiredPin.allowed, false);
    assert.ok(expiredPin.hardBlocks.some((f) => f.code === "NMC_PIN_MISSING_OR_EXPIRED"));
  });

  it("accepts normalized DBS Clear/Verified and checks certifications + skills + trainings", () => {
    const shift = resolveShiftWindowUtc("2026-07-15", "08:00", "16:00");
    const verifiedDbs = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({
        dbsCheck: { status: "Verified", expiryDate: new Date("2028-01-01T00:00:00.000Z") },
        certifications: [
          {
            name: "Clinical Skills",
            skills: ["PEG Feeding"],
            status: "Active",
            expiryDate: new Date("2028-01-01T00:00:00.000Z"),
          },
        ],
      }),
      slot: {
        startTime: shift.startTime,
        endTime: shift.endTime,
        residents: [
          {
            id: "res-1",
            fullName: "Alex Smith",
            doNotAssignIds: [],
            preferredCarerIds: ["staff-1"],
            requiredCertifications: ["PEG Feeding", "Safeguarding Adults Level 2"],
          },
        ],
      },
      referenceNow: refNow,
    });
    assert.equal(verifiedDbs.allowed, true);
    assert.equal(verifiedDbs.requiresOverrideReason, false);

    const missingCert = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({ certifications: [], trainings: [] }),
      slot: {
        startTime: shift.startTime,
        endTime: shift.endTime,
        requiresMedsCompetent: true,
        residents: [
          {
            id: "res-1",
            fullName: "Alex Smith",
            doNotAssignIds: [],
            preferredCarerIds: [],
            requiredCertifications: ["Tracheostomy Care"],
          },
        ],
      },
      referenceNow: refNow,
    });
    assert.equal(missingCert.allowed, true);
    assert.equal(missingCert.requiresOverrideReason, true);
    assert.ok(
      missingCert.overridesRequired.some((f) => f.code === "REQUIRED_CERTIFICATION_MISSING"),
    );
  });

  it("evaluates WTR 11h daily rest, 14-day weekly rest, and 48h avg opt-out", () => {
    const prev = resolveShiftWindowUtc("2026-07-14", "12:00", "22:00");
    const next = resolveShiftWindowUtc("2026-07-15", "07:00", "15:00"); // 9h gap < 11h
    const dailyRestRes = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({
        existingShifts: [{ shiftId: "s-prev", startTime: prev.startTime, endTime: prev.endTime }],
      }),
      slot: { startTime: next.startTime, endTime: next.endTime },
      referenceNow: refNow,
    });
    assert.equal(dailyRestRes.allowed, true);
    assert.ok(dailyRestRes.overridesRequired.some((f) => f.code === "WTR_DAILY_REST_11H"));

    // 14 consecutive 10h days -> violates both weekly rest and 48h average (over 2-week reference)
    const consecutiveShifts = Array.from({ length: 13 }, (_, idx) => {
      const day = String(idx + 1).padStart(2, "0");
      const w = resolveShiftWindowUtc(`2026-07-${day}`, "08:00", "18:00");
      return { shiftId: `d-${idx}`, startTime: w.startTime, endTime: w.endTime };
    });
    const day14 = resolveShiftWindowUtc("2026-07-14", "08:00", "18:00");
    const wtrBreach = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({ existingShifts: consecutiveShifts, wtrOptOut: false }),
      slot: { startTime: day14.startTime, endTime: day14.endTime },
      referenceNow: refNow,
      wtrReferenceWeeks: 2,
    });
    assert.ok(wtrBreach.overridesRequired.some((f) => f.code === "WTR_WEEKLY_REST_24H"));
    assert.ok(wtrBreach.overridesRequired.some((f) => f.code === "WTR_MAX_48H_WEEKLY_AVG"));

    const optedOut = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({ existingShifts: consecutiveShifts, wtrOptOut: true }),
      slot: { startTime: day14.startTime, endTime: day14.endTime },
      referenceNow: refNow,
      wtrReferenceWeeks: 2,
    });
    assert.equal(
      optedOut.overridesRequired.some((f) => f.code === "WTR_MAX_48H_WEEKLY_AVG"),
      false,
    );
  });

  it("permits manager self-assignment as audited advisory by default, and enforces Do-Not-Assign HardBlock", () => {
    const shift = resolveShiftWindowUtc("2026-07-15", "08:00", "16:00");
    const selfAssign = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({ userId: "mgr-1", fullName: "Manager Jane" }),
      slot: { startTime: shift.startTime, endTime: shift.endTime },
      actorUserId: "mgr-1",
      referenceNow: refNow,
    });
    assert.equal(selfAssign.allowed, true);
    assert.ok(selfAssign.advisories.some((f) => f.code === "MANAGER_SELF_ASSIGNMENT"));

    const dnaBlocked = evaluateAssignmentCompliance({
      staff: makeCompliantStaff({ userId: "carer-9", fullName: "Bob Carer" }),
      slot: {
        startTime: shift.startTime,
        endTime: shift.endTime,
        residents: [
          {
            id: "res-1",
            fullName: "Alex Smith",
            doNotAssignIds: ["carer-9"],
            preferredCarerIds: [],
            requiredCertifications: [],
          },
        ],
      },
      referenceNow: refNow,
    });
    assert.equal(dnaBlocked.allowed, false);
    assert.ok(dnaBlocked.hardBlocks.some((f) => f.code === "RESIDENT_DO_NOT_ASSIGN"));
  });
});
