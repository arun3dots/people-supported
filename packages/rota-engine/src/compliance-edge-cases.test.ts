import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateAssignmentCompliance } from "./compliance-evaluator";
import type { CandidateStaffInput } from "./types";
import { resolveShiftWindowUtc } from "./uk-time";

function makeBaseStaff(
  overrides: Partial<CandidateStaffInput> = {},
): CandidateStaffInput {
  return {
    userId: "staff-edge-1",
    fullName: "Priya Sharma",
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
    certifications: [],
    trainings: [],
    leaves: [],
    availabilities: [],
    existingShifts: [],
    ...overrides,
  };
}

describe("evaluateAssignmentCompliance edge cases", () => {
  const refNow = new Date("2026-07-01T09:00:00.000Z");

  it("clips cross-week overnight shift (Sun 20:00 -> Mon 08:00) against Student Visa 20h cap & contracted hours", () => {
    const monW1 = resolveShiftWindowUtc("2026-07-13", "08:00", "16:00"); // 8h W1
    const tueW1 = resolveShiftWindowUtc("2026-07-14", "08:00", "16:00"); // 8h W1 (16h total)
    const tueW2 = resolveShiftWindowUtc("2026-07-21", "08:00", "20:00"); // 12h W2
    const sunNight = resolveShiftWindowUtc("2026-07-19", "20:00", "08:00"); // 4h W1 + 8h W2

    // Exactly 20h in W1 (16+4) and exactly 20h in W2 (12+8) -> allowed!
    const exactFit = evaluateAssignmentCompliance({
      staff: makeBaseStaff({
        rightToWork: {
          rtwStatus: "Verified",
          expiryDate: new Date("2028-01-01T00:00:00.000Z"),
          maxHoursPerWeek: 20,
        },
        existingShifts: [
          { shiftId: "w1-1", startTime: monW1.startTime, endTime: monW1.endTime },
          { shiftId: "w1-2", startTime: tueW1.startTime, endTime: tueW1.endTime },
          { shiftId: "w2-1", startTime: tueW2.startTime, endTime: tueW2.endTime },
        ],
      }),
      slot: { startTime: sunNight.startTime, endTime: sunNight.endTime },
      referenceNow: refNow,
    });
    assert.equal(exactFit.allowed, true);

    // Adding 1h more in W2 (13h + 8h = 21h > 20h) -> HardBlock!
    const tueW2Long = resolveShiftWindowUtc("2026-07-21", "08:00", "21:00");
    const overW2 = evaluateAssignmentCompliance({
      staff: makeBaseStaff({
        contractedHoursPerWeek: 20,
        rightToWork: {
          rtwStatus: "Verified",
          expiryDate: new Date("2028-01-01T00:00:00.000Z"),
          maxHoursPerWeek: 20,
        },
        existingShifts: [
          { shiftId: "w2-long", startTime: tueW2Long.startTime, endTime: tueW2Long.endTime },
        ],
      }),
      slot: { startTime: sunNight.startTime, endTime: sunNight.endTime },
      referenceNow: refNow,
    });
    assert.equal(overW2.allowed, false);
    assert.ok(overW2.hardBlocks.some((f) => f.code === "VISA_WEEKLY_HOUR_CAP"));
    assert.ok(overW2.advisories.some((f) => f.code === "CONTRACTED_HOURS_EXCEEDED"));

    // Shift ending exact Monday 00:00 (Sun 16:00-00:00) must NOT check W2!
    const sunUntilMidnight = resolveShiftWindowUtc("2026-07-19", "16:00", "00:00");
    const wedW2Over = resolveShiftWindowUtc("2026-07-22", "08:00", "20:00");
    const thuW2Over = resolveShiftWindowUtc("2026-07-23", "08:00", "20:00");
    const boundaryShift = evaluateAssignmentCompliance({
      staff: makeBaseStaff({
        rightToWork: {
          rtwStatus: "Verified",
          expiryDate: new Date("2028-01-01T00:00:00.000Z"),
          maxHoursPerWeek: 20,
        },
        existingShifts: [
          { shiftId: "w2-a", startTime: wedW2Over.startTime, endTime: wedW2Over.endTime },
          { shiftId: "w2-b", startTime: thuW2Over.startTime, endTime: thuW2Over.endTime },
        ],
      }),
      slot: { startTime: sunUntilMidnight.startTime, endTime: sunUntilMidnight.endTime },
      referenceNow: refNow,
    });
    assert.equal(boundaryShift.allowed, true);
  });

  it("handles DateOverride overriding RecurringWeekly unavailability and overnight end-day unavailability", () => {
    const wedDay = resolveShiftWindowUtc("2026-07-15", "08:00", "16:00"); // Wed (dow 3)
    const overridden = evaluateAssignmentCompliance({
      staff: makeBaseStaff({
        availabilities: [
          { kind: "RecurringWeekly", dayOfWeek: 3, preference: "Unavailable" },
          {
            kind: "DateOverride",
            specificDate: "2026-07-15",
            preference: "Available",
          },
        ],
      }),
      slot: { startTime: wedDay.startTime, endTime: wedDay.endTime },
      referenceNow: refNow,
    });
    assert.equal(
      overridden.advisories.some((f) => f.code === "STAFF_SOFT_UNAVAILABLE"),
      false,
    );

    // Overnight Sat 20:00 -> Sun 08:00 must catch Sunday Unavailable!
    const satNight = resolveShiftWindowUtc("2026-07-18", "20:00", "08:00");
    const sundayBlocked = evaluateAssignmentCompliance({
      staff: makeBaseStaff({
        availabilities: [
          { kind: "RecurringWeekly", dayOfWeek: 0, preference: "Unavailable" },
        ],
      }),
      slot: { startTime: satNight.startTime, endTime: satNight.endTime },
      referenceNow: refNow,
    });
    assert.ok(
      sundayBlocked.advisories.some((f) => f.code === "STAFF_SOFT_UNAVAILABLE"),
    );
  });

  it("rejects empty certification skills and reports shortest WTR rest gap + bridging weekly rest", () => {
    const dayShift = resolveShiftWindowUtc("2026-07-15", "14:00", "22:00");
    const emptySkillRes = evaluateAssignmentCompliance({
      staff: makeBaseStaff({
        certifications: [
          {
            name: "First Aid",
            skills: ["", "   "],
            status: "Valid",
            expiryDate: new Date("2026-07-25T00:00:00.000Z"), // expires in 10d -> warning
          },
        ],
      }),
      slot: {
        startTime: dayShift.startTime,
        endTime: dayShift.endTime,
        residents: [
          {
            id: "r1",
            fullName: "Resident One",
            doNotAssignIds: [],
            preferredCarerIds: [],
            requiredCertifications: ["Tracheostomy Care"],
          },
        ],
      },
      referenceNow: refNow,
    });
    assert.ok(
      emptySkillRes.overridesRequired.some(
        (f) => f.code === "REQUIRED_CERTIFICATION_MISSING",
      ),
    );
    assert.ok(
      emptySkillRes.advisories.some((f) => f.code === "CREDENTIAL_EXPIRING_SOON"),
    );

    // Shortest WTR 11h daily rest gap wins regardless of shift array order
    const earlier = resolveShiftWindowUtc("2026-07-14", "20:00", "06:00"); // 8h before 14:00
    const closer = resolveShiftWindowUtc("2026-07-15", "06:00", "12:00"); // 2h before 14:00
    const restRes = evaluateAssignmentCompliance({
      staff: makeBaseStaff({
        existingShifts: [
          { shiftId: "farther", startTime: earlier.startTime, endTime: earlier.endTime },
          { shiftId: "closer", startTime: closer.startTime, endTime: closer.endTime },
        ],
      }),
      slot: { startTime: dayShift.startTime, endTime: dayShift.endTime },
      referenceNow: refNow,
    });
    const restFinding = restRes.overridesRequired.find(
      (f) => f.code === "WTR_DAILY_REST_11H",
    );
    assert.equal(restFinding?.metadata?.adjacentShiftId, "closer");
    assert.equal(restFinding?.metadata?.restHours, 2);

    // Bridging Sunday W1 between Mon-Sat W1 (6d) and Mon-Sat W2 (6d) -> 13 consecutive days!
    const w1AndW2Days = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13].map((d) => {
      const w = resolveShiftWindowUtc(`2026-07-${String(d).padStart(2, "0")}`, "08:00", "18:00");
      return { shiftId: `d-${d}`, startTime: w.startTime, endTime: w.endTime };
    });
    const bridgeDay7 = resolveShiftWindowUtc("2026-07-07", "08:00", "18:00");
    const bridgeRes = evaluateAssignmentCompliance({
      staff: makeBaseStaff({ existingShifts: w1AndW2Days, wtrOptOut: true }),
      slot: { startTime: bridgeDay7.startTime, endTime: bridgeDay7.endTime },
      referenceNow: refNow,
    });
    assert.ok(
      bridgeRes.overridesRequired.some((f) => f.code === "WTR_WEEKLY_REST_24H"),
    );

    // requireRtwRecord blocks when rightToWork is undefined too
    const missingRtw = evaluateAssignmentCompliance({
      staff: makeBaseStaff({ rightToWork: undefined }),
      slot: { startTime: dayShift.startTime, endTime: dayShift.endTime },
      policy: { requireRtwRecord: true },
      referenceNow: refNow,
    });
    assert.equal(missingRtw.allowed, false);
    assert.ok(
      missingRtw.hardBlocks.some((f) => f.code === "RTW_INVALID_OR_EXPIRED"),
    );
  });
});
