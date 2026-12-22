import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateSlReconciliation } from "./sl-hours";
import { resolveShiftWindowUtc } from "./uk-time";

describe("Supported Living commissioned vs delivered reconciliation", () => {
  it("calculates 1:1, 2:1 without double-counting, and sleep-in nights + disturbed hours separately", () => {
    const mon1to1 = resolveShiftWindowUtc("2026-07-13", "09:00", "16:00"); // 7h
    const tue1to1 = resolveShiftWindowUtc("2026-07-14", "09:00", "16:00"); // 7h -> 14h 1:1
    const wed2to1 = resolveShiftWindowUtc("2026-07-15", "09:00", "14:00"); // 5h 2:1 (2 carers = 10 staff-h = 5 support-h)
    const thu2to1 = resolveShiftWindowUtc("2026-07-16", "09:00", "14:00"); // 5h 2:1 (only 1 carer attended = 2.5 support-h)
    const friSleep = resolveShiftWindowUtc("2026-07-17", "22:00", "07:00"); // 1 sleep-in night + 90m disturbed

    const result = calculateSlReconciliation({
      fromDateKey: "2026-07-13",
      toDateKey: "2026-07-19",
      asOf: new Date("2026-07-20T09:00:00.000Z"),
      budgets: [
        {
          id: "bud-alex",
          scopeType: "Resident",
          residentId: "res-alex",
          residentName: "Alex Smith",
          commissioningLa: "Oxfordshire County Council",
          poReference: "PO-SL-101",
          sharedCoreHoursPerWeek: 0,
          oneToOneHoursPerWeek: 14,
          twoToOneHoursPerWeek: 10,
          sleepInNightsPerWeek: 1,
          wakingNightHoursPerWeek: 0,
        },
      ],
      shifts: [
        {
          id: "sh-1",
          targetResidentIds: ["res-alex"],
          startTime: mon1to1.startTime,
          endTime: mon1to1.endTime,
          status: "Published",
          shiftCategory: "OneToOne",
          slots: [{ id: "sl-1", slotStatus: "Assigned", assignedUserId: "c1" }],
          logs: [
            {
              userId: "c1",
              actualStartTime: mon1to1.startTime,
              actualEndTime: mon1to1.endTime,
              attendanceStatus: "Approved",
            },
          ],
        },
        {
          id: "sh-2",
          targetResidentIds: ["res-alex"],
          startTime: tue1to1.startTime,
          endTime: tue1to1.endTime,
          status: "Published",
          shiftCategory: "OneToOne",
          slots: [{ id: "sl-2", slotStatus: "Assigned", assignedUserId: "c1" }],
          logs: [
            {
              userId: "c1",
              actualStartTime: tue1to1.startTime,
              actualEndTime: tue1to1.endTime,
              attendanceStatus: "Approved",
            },
          ],
        },
        {
          id: "sh-3",
          targetResidentIds: ["res-alex"],
          startTime: wed2to1.startTime,
          endTime: wed2to1.endTime,
          status: "Published",
          shiftCategory: "TwoToOne",
          requiredHeadcount: 2,
          slots: [
            { id: "sl-3a", slotStatus: "Assigned", assignedUserId: "c1" },
            { id: "sl-3b", slotStatus: "Assigned", assignedUserId: "c2" },
          ],
          logs: [
            {
              userId: "c1",
              actualStartTime: wed2to1.startTime,
              actualEndTime: wed2to1.endTime,
              attendanceStatus: "Approved",
            },
            {
              userId: "c2",
              actualStartTime: wed2to1.startTime,
              actualEndTime: wed2to1.endTime,
              attendanceStatus: "Approved",
            },
          ],
        },
        {
          id: "sh-4",
          targetResidentIds: ["res-alex"],
          startTime: thu2to1.startTime,
          endTime: thu2to1.endTime,
          status: "Published",
          shiftCategory: "TwoToOne",
          requiredHeadcount: 2,
          slots: [
            { id: "sl-4a", slotStatus: "Assigned", assignedUserId: "c1" },
            { id: "sl-4b", slotStatus: "Assigned", assignedUserId: "c2" },
          ],
          logs: [
            {
              userId: "c1",
              actualStartTime: thu2to1.startTime,
              actualEndTime: thu2to1.endTime,
              attendanceStatus: "Pending",
            },
          ],
        },
        {
          id: "sh-5",
          targetResidentIds: ["res-alex"],
          startTime: friSleep.startTime,
          endTime: friSleep.endTime,
          status: "Published",
          shiftCategory: "SleepIn",
          isSleepIn: true,
          slots: [{ id: "sl-5", slotStatus: "Assigned", assignedUserId: "c1" }],
          logs: [
            {
              userId: "c1",
              actualStartTime: friSleep.startTime,
              actualEndTime: friSleep.endTime,
              disturbedSleepMinutes: 90,
              attendanceStatus: "Approved",
            },
          ],
        },
      ],
    });

    assert.equal(result.periodDays, 7);
    assert.equal(result.periodWeeks, 1);
    const row = result.rows[0];
    assert.ok(row);

    const oneToOne = row.categories.find((c) => c.category === "OneToOne");
    assert.equal(oneToOne?.commissioned, 14);
    assert.equal(oneToOne?.rosteredSupport, 14);
    assert.equal(oneToOne?.deliveredSupport, 14);
    assert.equal(oneToOne?.variance, 0);

    // 2:1 MUST NOT double count: 2 shifts × 5h × 2 staff = 20 staff hours, 10 support hours!
    const twoToOne = row.categories.find((c) => c.category === "TwoToOne");
    assert.equal(twoToOne?.commissioned, 10);
    assert.equal(twoToOne?.rosteredStaffHours, 20);
    assert.equal(twoToOne?.rosteredSupport, 10);
    assert.equal(twoToOne?.deliveredStaffHours, 15);
    assert.equal(twoToOne?.deliveredSupport, 7.5);
    assert.equal(twoToOne?.variance, -2.5);
    assert.equal(twoToOne?.riskFlag, "UnderDelivered");

    const sleepIn = row.categories.find((c) => c.category === "SleepIn");
    assert.equal(sleepIn?.unit, "nights");
    assert.equal(sleepIn?.commissioned, 1);
    assert.equal(sleepIn?.deliveredSupport, 1);
    assert.equal(sleepIn?.disturbedSleepHours, 1.5);

    assert.equal(row.totalCommissionedWakingHours, 24);
    assert.equal(row.totalRosteredWakingHours, 24);
    assert.equal(row.totalDisturbedSleepHours, 1.5);
    assert.equal(row.totalDeliveredWakingHours, 23); // 14 + 7.5 + 1.5 disturbed
    assert.equal(row.unverifiedAttendanceCount, 1); // sh-4 had Pending status
  });

  it("prevents cross-week Sleep-In double billing, excludes supernumerary logs, and flags unbudgeted delivery", () => {
    const sunSleep = resolveShiftWindowUtc("2026-07-19", "22:00", "07:00"); // Sun W1 -> Mon W2
    const monDay = resolveShiftWindowUtc("2026-07-13", "09:00", "17:00"); // 8h 1:1 + shadow trainee
    const budget = {
      id: "bud-1",
      scopeType: "Resident" as const,
      residentId: "res-1",
      sharedCoreHoursPerWeek: 0,
      oneToOneHoursPerWeek: 8,
      twoToOneHoursPerWeek: 0,
      sleepInNightsPerWeek: 1,
      wakingNightHoursPerWeek: 0,
    };
    const shifts = [
      {
        id: "sh-sun-sleep",
        targetResidentIds: ["res-1"],
        startTime: sunSleep.startTime,
        endTime: sunSleep.endTime,
        status: "Published",
        shiftCategory: "SleepIn",
        isSleepIn: true,
        slots: [{ id: "sl-s", slotStatus: "Assigned", assignedUserId: "c1" }],
        logs: [
          {
            userId: "c1",
            slotId: "sl-s",
            actualStartTime: sunSleep.startTime,
            actualEndTime: sunSleep.endTime,
            attendanceStatus: "Approved",
          },
        ],
      },
      {
        id: "sh-mon-1to1",
        targetResidentIds: ["res-1"],
        startTime: monDay.startTime,
        endTime: monDay.endTime,
        status: "Published",
        shiftCategory: "OneToOne",
        slots: [
          { id: "sl-core", slotStatus: "Assigned", assignedUserId: "c1" },
          { id: "sl-shadow", slotStatus: "Assigned", assignedUserId: "trainee-1", isSupernumerary: true },
        ],
        logs: [
          { userId: "c1", slotId: "sl-core", actualStartTime: monDay.startTime, actualEndTime: monDay.endTime, attendanceStatus: "Approved" },
          { userId: "trainee-1", slotId: "sl-shadow", actualStartTime: monDay.startTime, actualEndTime: monDay.endTime, attendanceStatus: "Pending" },
        ],
      },
      {
        id: "sh-unbudgeted-2to1",
        targetResidentIds: ["res-1"],
        startTime: resolveShiftWindowUtc("2026-07-14", "09:00", "13:00").startTime,
        endTime: resolveShiftWindowUtc("2026-07-14", "09:00", "13:00").endTime,
        status: "Published",
        shiftCategory: "TwoToOne",
        requiredHeadcount: 2,
        slots: [
          { id: "s2a", slotStatus: "Assigned", assignedUserId: "c1" },
          { id: "s2b", slotStatus: "Assigned", assignedUserId: "c2" },
        ],
        logs: [
          { userId: "c1", slotId: "s2a", actualStartTime: resolveShiftWindowUtc("2026-07-14", "09:00", "13:00").startTime, actualEndTime: resolveShiftWindowUtc("2026-07-14", "09:00", "13:00").endTime, attendanceStatus: "Approved" },
          { userId: "c2", slotId: "s2b", actualStartTime: resolveShiftWindowUtc("2026-07-14", "09:00", "13:00").startTime, actualEndTime: resolveShiftWindowUtc("2026-07-14", "09:00", "13:00").endTime, attendanceStatus: "Approved" },
        ],
      },
    ];

    const w1 = calculateSlReconciliation({
      fromDateKey: "2026-07-13",
      toDateKey: "2026-07-19",
      asOf: new Date("2026-07-21T09:00:00.000Z"),
      budgets: [budget],
      shifts,
    });
    const w2 = calculateSlReconciliation({
      fromDateKey: "2026-07-20",
      toDateKey: "2026-07-26",
      asOf: new Date("2026-07-27T09:00:00.000Z"),
      budgets: [budget],
      shifts,
    });

    const w1Row = w1.rows[0]!;
    const w2Row = w2.rows[0]!;
    assert.equal(w1Row.totalSleepInNightsDelivered, 1);
    assert.equal(w2Row.totalSleepInNightsDelivered, 0); // NOT double-counted in Week 2!
    assert.equal(w1Row.categories.find((c) => c.category === "OneToOne")?.deliveredSupport, 8); // supernumerary excluded!
    assert.equal(w1Row.unverifiedAttendanceCount, 0); // trainee Pending log excluded!
    assert.equal(w1Row.categories.find((c) => c.category === "TwoToOne")?.riskFlag, "OverDelivered");
  });
});
