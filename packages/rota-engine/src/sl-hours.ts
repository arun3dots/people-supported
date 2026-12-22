import {
  calculateShiftDurationBreakdown,
  diffUkDateKeysDays,
  getUkDayBounds,
  getUkRangeExclusiveEnd,
  overlapDurationMinutes,
  toUkDateKey,
} from "./uk-time";
import type {
  CalculateSlReconciliationInput,
  SlBudgetInput,
  SlBudgetReconciliationRow,
  SlCategoryMetrics,
  SlReconciliationCategory,
  SlReconciliationResult,
  SlShiftInput,
} from "./sl-hours.types";

export * from "./sl-hours.types";

const SL_CATEGORIES: readonly SlReconciliationCategory[] = [
  "SharedCore",
  "OneToOne",
  "TwoToOne",
  "SleepIn",
  "WakingNight",
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toSlCategory(
  raw: string,
  isSleepIn?: boolean,
): SlReconciliationCategory | null {
  if (isSleepIn || raw === "SleepIn") return "SleepIn";
  if (raw === "OneToOne") return "OneToOne";
  if (raw === "TwoToOne") return "TwoToOne";
  if (raw === "WakingNight") return "WakingNight";
  if (
    raw === "SharedCore" ||
    raw === "ResidentialFloor" ||
    raw === "NursingFloor"
  ) {
    return "SharedCore";
  }
  return null;
}

function shiftMatchesBudget(shift: SlShiftInput, budget: SlBudgetInput): boolean {
  if (budget.scopeType === "Resident" && budget.residentId) {
    if (shift.targetResidentIds?.includes(budget.residentId)) return true;
    return shift.slots.some((sl) =>
      sl.assignedResidentIds?.includes(budget.residentId!),
    );
  }
  if (budget.scopeType === "Scheme" && budget.schemeId) {
    return shift.schemeId === budget.schemeId;
  }
  return false;
}

function getCommissionedForCategory(
  budget: SlBudgetInput,
  cat: SlReconciliationCategory,
  periodWeeks: number,
): number {
  switch (cat) {
    case "SharedCore":
      return round2(budget.sharedCoreHoursPerWeek * periodWeeks);
    case "OneToOne":
      return round2(budget.oneToOneHoursPerWeek * periodWeeks);
    case "TwoToOne":
      return round2(budget.twoToOneHoursPerWeek * periodWeeks);
    case "SleepIn":
      return round2(budget.sleepInNightsPerWeek * periodWeeks);
    case "WakingNight":
      return round2(budget.wakingNightHoursPerWeek * periodWeeks);
  }
}

export function calculateSlReconciliation(
  input: CalculateSlReconciliationInput,
): SlReconciliationResult {
  const { fromDateKey, toDateKey, budgets, shifts } = input;
  const asOf = input.asOf ?? new Date();
  const periodDays = diffUkDateKeysDays(fromDateKey, toDateKey) + 1;
  if (periodDays <= 0) {
    throw new Error("toDateKey must be on or after fromDateKey.");
  }
  const periodWeeks = periodDays / 7;
  const periodStart = getUkDayBounds(fromDateKey).start;
  const periodEnd = getUkRangeExclusiveEnd(toDateKey);
  const activeShifts = shifts.filter((s) => s.status !== "Cancelled");

  const rows: SlBudgetReconciliationRow[] = budgets.map((budget) => {
    const acc = new Map<
      SlReconciliationCategory,
      {
        rosteredSupport: number;
        rosteredStaffHours: number;
        deliveredSupport: number;
        deliveredStaffHours: number;
        disturbedSleepHours: number;
      }
    >();
    for (const cat of SL_CATEGORIES) {
      acc.set(cat, {
        rosteredSupport: 0,
        rosteredStaffHours: 0,
        deliveredSupport: 0,
        deliveredStaffHours: 0,
        disturbedSleepHours: 0,
      });
    }

    let unverifiedAttendanceCount = 0;
    let understaffedTwoToOneCount = 0;

    for (const shift of activeShifts) {
      if (!shiftMatchesBudget(shift, budget)) continue;
      const cat = toSlCategory(shift.shiftCategory, shift.isSleepIn);
      if (!cat) continue;
      const bucket = acc.get(cat);
      if (!bucket) continue;

      const shiftOverlapMin = overlapDurationMinutes(
        shift.startTime,
        shift.endTime,
        periodStart,
        periodEnd,
      );
      if (shiftOverlapMin <= 0) continue;

      const totalShiftMin = Math.max(
        1,
        (shift.endTime.getTime() - shift.startTime.getTime()) / 60_000,
      );
      const periodRatio = shiftOverlapMin / totalShiftMin;

      const filledSlots = shift.slots.filter(
        (sl) =>
          !sl.isSupernumerary &&
          (sl.slotStatus === "Assigned" || sl.slotStatus === "AgencyBooked"),
      );
      const breakdown = calculateShiftDurationBreakdown({
        startTime: shift.startTime,
        endTime: shift.endTime,
        breakDurationMinutes: shift.breakDurationMinutes,
        isBreakPaid: shift.isBreakPaid,
        isSleepIn: cat === "SleepIn",
      });

      const slotCount = filledSlots.length;
      const required2to1 = Math.max(2, shift.requiredHeadcount ?? 2);
      const shiftStartDateKey = toUkDateKey(shift.startTime);
      const sleepInAttributedToPeriod =
        shiftStartDateKey >= fromDateKey && shiftStartDateKey <= toDateKey;

      if (cat === "SleepIn") {
        if (sleepInAttributedToPeriod) {
          bucket.rosteredSupport += slotCount > 0 ? 1 : 0;
        }
        bucket.rosteredStaffHours += breakdown.grossHours * periodRatio * slotCount;
      } else if (cat === "TwoToOne") {
        const staffHours = breakdown.wakingHours * periodRatio * slotCount;
        bucket.rosteredStaffHours += staffHours;
        bucket.rosteredSupport +=
          Math.min(slotCount, required2to1) > 0 ? staffHours / required2to1 : 0;
        if (slotCount < required2to1) understaffedTwoToOneCount++;
      } else {
        const staffHours = breakdown.wakingHours * periodRatio * slotCount;
        bucket.rosteredStaffHours += staffHours;
        bucket.rosteredSupport += staffHours;
      }

      const supernumerarySlotIds = new Set(
        shift.slots.filter((sl) => sl.isSupernumerary).map((sl) => sl.id),
      );
      const coreUserIds = new Set(
        filledSlots.map((sl) => sl.assignedUserId).filter((u): u is string => Boolean(u)),
      );
      const supernumeraryOnlyUserIds = new Set(
        shift.slots
          .filter((sl) => sl.isSupernumerary && sl.assignedUserId && !coreUserIds.has(sl.assignedUserId))
          .map((sl) => sl.assignedUserId!),
      );
      const completedLogs = shift.logs.filter((l) => {
        if ((l.adjustedEndTime ?? l.actualEndTime) == null) return false;
        if (l.slotId && supernumerarySlotIds.has(l.slotId)) return false;
        if (!l.slotId && supernumeraryOnlyUserIds.has(l.userId)) return false;
        return true;
      });
      if (
        shift.endTime.getTime() <= asOf.getTime() &&
        slotCount > 0 &&
        (completedLogs.length === 0 ||
          completedLogs.some(
            (l) =>
              l.attendanceStatus !== "Approved" &&
              l.attendanceStatus !== "Locked",
          ))
      ) {
        unverifiedAttendanceCount++;
      }

      let shiftDeliveredStaffHours = 0;
      let shiftDisturbedHours = 0;
      let validDeliveredLogsInPeriod = 0;
      for (const log of completedLogs) {
        const logStart = log.adjustedStartTime ?? log.actualStartTime;
        const logEnd = log.adjustedEndTime ?? log.actualEndTime;
        if (!logEnd || logEnd.getTime() <= logStart.getTime()) continue;
        const logOverlapMin = overlapDurationMinutes(
          logStart,
          logEnd,
          periodStart,
          periodEnd,
        );
        if (logOverlapMin <= 0) continue;
        validDeliveredLogsInPeriod++;
        const logTotalMin = Math.max(
          1,
          (logEnd.getTime() - logStart.getTime()) / 60_000,
        );
        const logRatio = logOverlapMin / logTotalMin;
        const logBreakdown = calculateShiftDurationBreakdown({
          startTime: logStart,
          endTime: logEnd,
          breakDurationMinutes:
            log.adjustedBreakMinutes ?? shift.breakDurationMinutes,
          isBreakPaid: shift.isBreakPaid,
          isSleepIn: cat === "SleepIn",
          disturbedSleepMinutes: log.disturbedSleepMinutes ?? 0,
        });
        shiftDeliveredStaffHours +=
          cat === "SleepIn"
            ? logBreakdown.grossHours * logRatio
            : logBreakdown.wakingHours * logRatio;
        shiftDisturbedHours += logBreakdown.disturbedSleepHours * logRatio;
      }

      if (cat === "SleepIn") {
        if (sleepInAttributedToPeriod && validDeliveredLogsInPeriod > 0) {
          bucket.deliveredSupport += 1;
        }
        bucket.deliveredStaffHours += shiftDeliveredStaffHours;
        bucket.disturbedSleepHours += shiftDisturbedHours;
      } else if (cat === "TwoToOne") {
        bucket.deliveredStaffHours += shiftDeliveredStaffHours;
        bucket.deliveredSupport += shiftDeliveredStaffHours / required2to1;
      } else {
        bucket.deliveredStaffHours += shiftDeliveredStaffHours;
        bucket.deliveredSupport += shiftDeliveredStaffHours;
      }
    }

    const categories: SlCategoryMetrics[] = SL_CATEGORIES.map((cat) => {
      const commissioned = getCommissionedForCategory(budget, cat, periodWeeks);
      const data = acc.get(cat)!;
      const rosteredSupport = round2(data.rosteredSupport);
      const rosteredStaffHours = round2(data.rosteredStaffHours);
      const deliveredSupport = round2(data.deliveredSupport);
      const deliveredStaffHours = round2(data.deliveredStaffHours);
      const disturbedSleepHours = round2(data.disturbedSleepHours);
      const variance = round2(deliveredSupport - commissioned);
      const variancePercent =
        commissioned > 0 ? round2((variance / commissioned) * 100) : null;
      const riskFlag: SlCategoryMetrics["riskFlag"] =
        variancePercent != null && variancePercent <= -10
          ? "UnderDelivered"
          : (variancePercent != null && variancePercent >= 10) ||
              (commissioned === 0 && deliveredSupport > 0)
            ? "OverDelivered"
            : "OnTrack";

      return {
        category: cat,
        unit: cat === "SleepIn" ? "nights" : "hours",
        commissioned,
        rosteredSupport,
        rosteredStaffHours,
        deliveredSupport,
        deliveredStaffHours,
        disturbedSleepHours,
        variance,
        variancePercent,
        riskFlag,
      };
    });

    const wakingCats = categories.filter((c) => c.category !== "SleepIn");
    const sleepCat = categories.find((c) => c.category === "SleepIn");
    const totalCommissionedWakingHours = round2(
      wakingCats.reduce((sum, c) => sum + c.commissioned, 0),
    );
    const totalRosteredWakingHours = round2(
      wakingCats.reduce((sum, c) => sum + c.rosteredSupport, 0),
    );
    const totalDisturbedSleepHours = sleepCat?.disturbedSleepHours ?? 0;
    const totalDeliveredWakingHours = round2(
      wakingCats.reduce((sum, c) => sum + c.deliveredSupport, 0) +
        totalDisturbedSleepHours,
    );

    return {
      budgetId: budget.id,
      scopeType: budget.scopeType,
      schemeId: budget.schemeId ?? null,
      schemeName: budget.schemeName ?? null,
      residentId: budget.residentId ?? null,
      residentName: budget.residentName ?? null,
      commissioningLa: budget.commissioningLa ?? null,
      poReference: budget.poReference ?? null,
      periodWeeks: round2(periodWeeks),
      categories,
      totalCommissionedWakingHours,
      totalRosteredWakingHours,
      totalDeliveredWakingHours,
      totalDisturbedSleepHours,
      totalSleepInNightsCommissioned: sleepCat?.commissioned ?? 0,
      totalSleepInNightsDelivered: sleepCat?.deliveredSupport ?? 0,
      wakingVarianceHours: round2(
        totalDeliveredWakingHours - totalCommissionedWakingHours,
      ),
      unverifiedAttendanceCount,
      understaffedTwoToOneCount,
    };
  });

  return {
    fromDateKey,
    toDateKey,
    periodDays,
    periodWeeks: round2(periodWeeks),
    rows,
  };
}
