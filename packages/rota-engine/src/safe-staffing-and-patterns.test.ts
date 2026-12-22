import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateSafeStaffing } from "./safe-staffing";
import { expandRotaPattern } from "./pattern-expander";
import {
  getSettingTerminology,
  mapCareHomeTypeToSetting,
} from "./setting-defaults";
import { resolveShiftWindowUtc } from "./uk-time";

describe("safe-staffing & rolling pattern expander", () => {
  it("maps careHomeType values and returns setting-specific terminology", () => {
    assert.equal(
      mapCareHomeTypeToSetting("Dual Registered (Nursing & Residential)"),
      "DualRegistered",
    );
    assert.equal(mapCareHomeTypeToSetting("Supported Living"), "SupportedLiving");
    assert.equal(mapCareHomeTypeToSetting("Nursing Home"), "NursingCare");
    assert.equal(mapCareHomeTypeToSetting("Residential Care Home"), "ResidentialCare");

    assert.equal(getSettingTerminology("SupportedLiving").locationSingular, "Property / House");
    assert.equal(getSettingTerminology("NursingCare").leadRoleLabel, "Nurse-in-Charge");
    assert.equal(getSettingTerminology("ResidentialCare").leadRoleLabel, "Shift Leader");
  });

  it("detects 24/7 RN gaps in Nursing wings while allowing agency RN to clear the gap", () => {
    const nightWindow = resolveShiftWindowUtc("2026-07-15", "20:00", "08:00");
    const rules = [
      {
        id: "rule-oak-night",
        name: "Oak Nursing Night",
        wingId: "wing-oak",
        shiftBand: "Night",
        startTime: "20:00",
        endTime: "08:00",
        shiftCategory: "NursingFloor",
        minStaffCount: 3,
        roleRequirements: [
          {
            operationalRole: "NurseInCharge",
            minCount: 1,
            requiresNmcPin: true,
            isNurseInCharge: true,
          },
          { operationalRole: "HealthcareAssistant", minCount: 2 },
        ],
      },
    ];
    const wings = [
      { id: "wing-oak", name: "Oak Nursing Wing", careSettingOverride: "NursingCare" },
    ];

    // Shift with 2 HCAs + 1 Supernumerary RN (supernumerary must NOT count toward floor RN!)
    const gapResult = evaluateSafeStaffing({
      branchCareSetting: "DualRegistered",
      fromDateKey: "2026-07-15",
      toDateKey: "2026-07-15",
      rules,
      wings,
      shifts: [
        {
          id: "sh-1",
          wingId: "wing-oak",
          startTime: nightWindow.startTime,
          endTime: nightWindow.endTime,
          status: "Published",
          shiftCategory: "NursingFloor",
          slots: [
            { id: "sl-1", operationalRole: "HealthcareAssistant", slotStatus: "Assigned", assignedUserId: "u1" },
            { id: "sl-2", operationalRole: "HealthcareAssistant", slotStatus: "Assigned", assignedUserId: "u2" },
            {
              id: "sl-3",
              operationalRole: "NurseInCharge",
              slotStatus: "Assigned",
              assignedUserId: "u3",
              isSupernumerary: true,
              isNurseInCharge: true,
              requiresNmcPin: true,
            },
          ],
        },
      ],
    });
    assert.ok(gapResult.gaps.some((g) => g.kind === "RN_24_7_GAP"));
    assert.ok(gapResult.gaps.some((g) => g.kind === "NURSE_IN_CHARGE_MISSING"));
    assert.ok(gapResult.criticalGaps >= 2);

    // Booking an external Agency Nurse-in-Charge clears all gaps
    const clearedResult = evaluateSafeStaffing({
      branchCareSetting: "DualRegistered",
      fromDateKey: "2026-07-15",
      toDateKey: "2026-07-15",
      rules,
      wings,
      shifts: [
        {
          id: "sh-1",
          wingId: "wing-oak",
          startTime: nightWindow.startTime,
          endTime: nightWindow.endTime,
          status: "Published",
          shiftCategory: "NursingFloor",
          slots: [
            { id: "sl-1", operationalRole: "HealthcareAssistant", slotStatus: "Assigned", assignedUserId: "u1" },
            { id: "sl-2", operationalRole: "HealthcareAssistant", slotStatus: "Assigned", assignedUserId: "u2" },
            {
              id: "sl-3",
              operationalRole: "NurseInCharge",
              slotStatus: "AgencyBooked",
              agencyBookingId: "ag-1",
              isNurseInCharge: true,
              requiresNmcPin: true,
            },
          ],
        },
      ],
    });
    assert.equal(clearedResult.totalGaps, 0);
  });

  it("flags under-filled 2:1 Supported Living dedicated support pairs", () => {
    const win = resolveShiftWindowUtc("2026-07-15", "09:00", "14:00");
    const res = evaluateSafeStaffing({
      branchCareSetting: "SupportedLiving",
      fromDateKey: "2026-07-15",
      toDateKey: "2026-07-15",
      rules: [],
      shifts: [
        {
          id: "sh-2to1",
          startTime: win.startTime,
          endTime: win.endTime,
          status: "Published",
          shiftCategory: "TwoToOne",
          requiredHeadcount: 2,
          targetResidentIds: ["res-alex"],
          slots: [
            { id: "s1", operationalRole: "SupportWorker", slotStatus: "Assigned", assignedUserId: "u1" },
            { id: "s2", operationalRole: "SupportWorker", slotStatus: "Open" },
          ],
        },
      ],
    });
    assert.equal(res.totalGaps, 1);
    assert.equal(res.gaps[0]?.kind, "TWO_TO_ONE_UNDERFILLED");
    assert.equal(res.gaps[0]?.shortfall, 1);
  });

  it("expands a 2-week rolling pattern across Spring Forward DST with duplicate detection", () => {
    const existing = resolveShiftWindowUtc("2026-03-28", "20:00", "08:00");
    const res = expandRotaPattern({
      pattern: {
        id: "pat-1",
        name: "2-Week Rolling Night",
        cycleWeeks: 2,
        wingId: "wing-1",
        slots: [
          {
            id: "tpl-w0-sat",
            weekIndex: 0,
            dayOfWeek: 6, // Saturday
            startTime: "20:00",
            endTime: "08:00",
            shiftCategory: "NursingFloor",
            operationalRole: "RegisteredNurse",
            requiredCount: 2,
            defaultUserId: "nurse-1",
            isNurseInCharge: true,
          },
          {
            id: "tpl-w1-mon",
            weekIndex: 1,
            dayOfWeek: 1, // Monday
            startTime: "08:00",
            endTime: "20:00",
            shiftCategory: "NursingFloor",
            operationalRole: "RegisteredNurse",
            requiredCount: 1,
          },
        ],
      },
      fromDateKey: "2026-03-23", // Mon Week 0
      toDateKey: "2026-04-05", // Sun Week 1
      existingShifts: [
        {
          id: "existing-1",
          wingId: "wing-1",
          startTime: existing.startTime,
          endTime: existing.endTime,
          shiftCategory: "NursingFloor",
        },
      ],
    });

    assert.equal(res.totalShifts, 2);
    assert.equal(res.totalSlots, 3);
    assert.equal(res.duplicateConflictsCount, 1);
    // Saturday 2026-03-28 overnight across Spring Forward Sunday = 11h
    const satShift = res.shifts.find((s) => s.ukDateKey === "2026-03-28");
    assert.ok(satShift);
    assert.equal(
      (satShift.endTime.getTime() - satShift.startTime.getTime()) / 3_600_000,
      11,
    );
    assert.equal(satShift.slots[0]?.assignedUserId, "nurse-1");
    assert.equal(satShift.slots[1]?.slotStatus, "Open");
  });

  it("does not allow handover overlap to mask an empty Night/Late band and prevents RN role double-counting", () => {
    const dayWithHandover = resolveShiftWindowUtc("2026-07-15", "08:00", "20:15");
    const rules = [
      {
        id: "r-day",
        name: "Oak Day",
        wingId: "wing-oak",
        shiftBand: "LongDay",
        startTime: "08:00",
        endTime: "20:00",
        shiftCategory: "NursingFloor",
        minStaffCount: 4,
        roleRequirements: [
          { operationalRole: "NurseInCharge", minCount: 1, requiresNmcPin: true, isNurseInCharge: true },
          { operationalRole: "RegisteredNurse", minCount: 1, requiresNmcPin: true },
          { operationalRole: "HealthcareAssistant", minCount: 2 },
        ],
      },
      {
        id: "r-night",
        name: "Oak Night",
        wingId: "wing-oak",
        shiftBand: "Night",
        startTime: "20:00",
        endTime: "08:00",
        shiftCategory: "NursingFloor",
        minStaffCount: 2,
        roleRequirements: [
          { operationalRole: "NurseInCharge", minCount: 1, requiresNmcPin: true, isNurseInCharge: true },
          { operationalRole: "HealthcareAssistant", minCount: 1 },
        ],
      },
    ];
    const res = evaluateSafeStaffing({
      branchCareSetting: "NursingCare",
      fromDateKey: "2026-07-15",
      toDateKey: "2026-07-15",
      rules,
      wings: [{ id: "wing-oak", name: "Oak Nursing Wing" }],
      shifts: [
        {
          id: "sh-day",
          wingId: "wing-oak",
          startTime: dayWithHandover.startTime,
          endTime: dayWithHandover.endTime,
          status: "Published",
          shiftCategory: "NursingFloor",
          slots: [
            // Only 1 NIC + 2 HCAs (missing 2nd RN!) — NIC must NOT satisfy both NIC and RegisteredNurse!
            { id: "s1", operationalRole: "NurseInCharge", slotStatus: "Assigned", isNurseInCharge: true, requiresNmcPin: true },
            { id: "s2", operationalRole: "HealthcareAssistant", slotStatus: "Assigned" },
            { id: "s3", operationalRole: "HealthcareAssistant", slotStatus: "Assigned" },
          ],
        },
      ],
    });

    // Night band MUST show RN_24_7_GAP despite Day's 15m handover overlap!
    assert.ok(res.gaps.some((g) => g.ruleId === "r-night" && g.kind === "RN_24_7_GAP"));
    // Day band MUST flag missing 2nd RegisteredNurse (not double-counting NIC)
    assert.ok(
      res.gaps.some(
        (g) => g.ruleId === "r-day" && g.kind === "ROLE_SHORTFALL" && g.message.includes("RegisteredNurse"),
      ),
    );
    assert.equal(
      res.gaps.some((g) => g.ruleId === "r-day" && g.kind === "NURSE_IN_CHARGE_MISSING"),
      false,
    );
  });

  it("ignores handover overlaps and distinct-resident 1:1 shifts in pattern duplicate detection", () => {
    const existingEarly = resolveShiftWindowUtc("2026-07-13", "07:00", "15:00");
    const existingResA = resolveShiftWindowUtc("2026-07-13", "09:00", "17:00");
    const res = expandRotaPattern({
      pattern: {
        id: "pat-2",
        name: "Late & Resident B",
        cycleWeeks: 1,
        wingId: "wing-1",
        slots: [
          {
            id: "tpl-late",
            weekIndex: 0,
            dayOfWeek: 1,
            startTime: "14:00",
            endTime: "22:00",
            shiftCategory: "NursingFloor",
            operationalRole: "RegisteredNurse",
            requiredCount: 1,
          },
          {
            id: "tpl-res-b",
            weekIndex: 0,
            dayOfWeek: 1,
            startTime: "09:00",
            endTime: "17:00",
            shiftCategory: "OneToOne",
            operationalRole: "SupportWorker",
            requiredCount: 1,
            residentIds: ["res-b"],
          },
        ],
      },
      fromDateKey: "2026-07-13",
      toDateKey: "2026-07-13",
      existingShifts: [
        {
          id: "ex-early",
          wingId: "wing-1",
          startTime: existingEarly.startTime,
          endTime: existingEarly.endTime,
          shiftCategory: "NursingFloor",
        },
        {
          id: "ex-res-a",
          wingId: "wing-1",
          startTime: existingResA.startTime,
          endTime: existingResA.endTime,
          shiftCategory: "OneToOne",
          targetResidentIds: ["res-a"],
        },
      ],
    });
    assert.equal(res.duplicateConflictsCount, 0);
  });
});
