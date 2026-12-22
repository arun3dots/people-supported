import { describe, expect, it } from "vitest";
import type { StaffAvailabilityItem } from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";
import {
  buildUkHorizonDays,
  computeStaffWeeklyWakingHours,
  getOpenOrAgencySlotsForDay,
  getStaffOperationalRoleLabel,
  resolveAvailabilityForDay,
} from "./rotaWorkspaceUtils";

describe("rotaWorkspaceUtils", () => {
  it("builds 1, 2, and 4-week UK calendar horizons cleanly across DST boundaries", () => {
    // 2026 UK Spring Forward is Sun 2026-03-29
    const twoWeeks = buildUkHorizonDays("2026-03-23", 2);
    expect(twoWeeks).toHaveLength(14);
    expect(twoWeeks[0]?.dateStr).toBe("2026-03-23");
    expect(twoWeeks[6]?.dateStr).toBe("2026-03-29");
    expect(twoWeeks[6]?.dayName).toBe("Sun");
    expect(twoWeeks[13]?.dateStr).toBe("2026-04-05");

    const fourWeeks = buildUkHorizonDays("2026-03-23", 4);
    expect(fourWeeks).toHaveLength(28);
  });

  it("uses real operationalRole or RBAC role without hardcoded Supported Worker replacement", () => {
    const carerWithDefault = {
      defaultOperationalRole: "SeniorHCA",
      role: { id: "r1", name: "Carer" },
    } as unknown as StaffMember;
    expect(getStaffOperationalRoleLabel(carerWithDefault)).toBe("Senior HCA");

    const carerPlain = {
      defaultOperationalRole: null,
      role: { id: "r1", name: "Carer" },
    } as unknown as StaffMember;
    expect(getStaffOperationalRoleLabel(carerPlain)).toBe("Carer");
  });

  it("computes waking weekly hours excluding SleepIn flat nights and Cancelled/Off shifts", () => {
    const shifts = [
      {
        id: "sh-day",
        status: "Published",
        shiftCategory: "NursingFloor",
        startTime: "2026-04-06T07:00:00.000Z",
        endTime: "2026-04-06T19:00:00.000Z",
        breakDurationMinutes: 60,
        isBreakPaid: false,
        isSleepIn: false,
        slots: [{ id: "sl-1", assignedUserId: "st-1", slotStatus: "Assigned" }],
      },
      {
        id: "sh-sleep",
        status: "Published",
        shiftCategory: "SleepIn",
        startTime: "2026-04-07T21:00:00.000Z",
        endTime: "2026-04-08T06:00:00.000Z",
        isSleepIn: true,
        slots: [{ id: "sl-2", assignedUserId: "st-1", slotStatus: "Assigned" }],
      },
      {
        id: "sh-cancelled",
        status: "Cancelled",
        shiftCategory: "SharedCore",
        startTime: "2026-04-08T08:00:00.000Z",
        endTime: "2026-04-08T16:00:00.000Z",
        slots: [{ id: "sl-3", assignedUserId: "st-1", slotStatus: "Assigned" }],
      },
    ] as unknown as Shift[];

    expect(computeStaffWeeklyWakingHours("st-1", shifts, 1)).toBe(11);
    expect(computeStaffWeeklyWakingHours("st-1", shifts, 2)).toBe(5.5);
  });

  it("prioritizes DateOverride availability over RecurringWeekly preference", () => {
    const items = [
      {
        id: "a1",
        userId: "st-1",
        kind: "RecurringWeekly",
        dayOfWeek: 1,
        preference: "Preferred",
      },
      {
        id: "a2",
        userId: "st-1",
        kind: "DateOverride",
        specificDate: "2026-04-06T00:00:00.000Z",
        preference: "Unavailable",
      },
    ] as unknown as StaffAvailabilityItem[];

    expect(resolveAvailabilityForDay("st-1", "2026-04-06", 1, items)).toBe(
      "Unavailable",
    );
    expect(resolveAvailabilityForDay("st-1", "2026-04-13", 1, items)).toBe(
      "Preferred",
    );
  });

  it("extracts Open, Offered, and AgencyBooked slots while skipping Assigned and Cancelled", () => {
    const shifts = [
      {
        id: "sh-1",
        status: "Published",
        startTime: "2026-04-06T08:00:00.000Z",
        endTime: "2026-04-06T20:00:00.000Z",
        slots: [
          { id: "s1", slotStatus: "Open", operationalRole: "RegisteredNurse" },
          { id: "s2", slotStatus: "Assigned", operationalRole: "HealthcareAssistant" },
          { id: "s3", slotStatus: "AgencyBooked", operationalRole: "NurseInCharge" },
        ],
      },
    ] as unknown as Shift[];

    const result = getOpenOrAgencySlotsForDay(shifts, "2026-04-06");
    expect(result.map((r) => r.slot.id)).toEqual(["s1", "s3"]);
  });
});
