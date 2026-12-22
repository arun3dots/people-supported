import {
  isRnOperationalRole,
  isWorkingShift,
  resolveEffectiveWingSetting,
} from "./setting-defaults";
import {
  addUkCalendarDaysToKey,
  diffUkDateKeysDays,
  getUkDayOfWeek,
  rangesOverlap,
  resolveShiftWindowUtc,
  toUkDateKey,
} from "./uk-time";
import type {
  EvaluateSafeStaffingInput,
  SafeStaffingEvaluationResult,
  SafeStaffingGap,
  SafeStaffingGapKind,
  SafeStaffingWingMeta,
  WingBandCoverageRow,
} from "./safe-staffing.types";
import {
  evaluateWindowMinimumCoverage,
  isFilledFloorSlot,
} from "./safe-staffing-matcher";

export * from "./safe-staffing.types";

export function evaluateSafeStaffing(
  input: EvaluateSafeStaffingInput,
): SafeStaffingEvaluationResult {
  const {
    branchCareSetting,
    fromDateKey,
    toDateKey,
    rules,
    shifts,
    includeDrafts = true,
  } = input;
  const wingMap = new Map<string, SafeStaffingWingMeta>();
  for (const w of input.wings ?? []) wingMap.set(w.id, w);

  const eligibleShifts = shifts.filter((s) => {
    if (s.status === "Cancelled") return false;
    if (!includeDrafts && s.status !== "Published") return false;
    return isWorkingShift(s.shiftCategory, s.careType);
  });

  const gaps: SafeStaffingGap[] = [];
  const wingBandMatrix: WingBandCoverageRow[] = [];
  const totalDays = Math.max(0, diffUkDateKeysDays(fromDateKey, toDateKey));
  const activeRules = rules.filter((r) => r.isActive !== false);

  for (let offset = 0; offset <= totalDays; offset++) {
    const ukDateKey = addUkCalendarDaysToKey(fromDateKey, offset);
    const ukDow = getUkDayOfWeek(ukDateKey);

    for (const rule of activeRules) {
      if (rule.dayOfWeek != null && rule.dayOfWeek !== ukDow) continue;

      const window = resolveShiftWindowUtc(ukDateKey, rule.startTime, rule.endTime);
      const wingMeta = rule.wingId ? wingMap.get(rule.wingId) : undefined;
      const effectiveSetting = resolveEffectiveWingSetting(
        branchCareSetting,
        wingMeta?.careSettingOverride,
      );

      const matchingShifts = eligibleShifts.filter((s) => {
        if (!rangesOverlap(s.startTime, s.endTime, window.startTime, window.endTime)) {
          return false;
        }
        if (rule.wingId && s.wingId !== rule.wingId) return false;
        if (rule.schemeId && s.schemeId !== rule.schemeId) return false;
        if (rule.residentId) {
          const targets = s.targetResidentIds ?? [];
          const slotHasResident = s.slots.some((sl) =>
            sl.assignedResidentIds?.includes(rule.residentId!),
          );
          if (!targets.includes(rule.residentId) && !slotHasResident) return false;
        }
        return true;
      });

      const coverage = evaluateWindowMinimumCoverage(
        window.startTime,
        window.endTime,
        matchingShifts,
        rule.roleRequirements,
      );
      const filledStaffCount = coverage.minFilledStaff;
      const rnFilled = coverage.minRnFilled;
      const rnRequiredFromRoles = rule.roleRequirements.reduce(
        (acc, r) =>
          r.requiresNmcPin || isRnOperationalRole(r.operationalRole)
            ? acc + r.minCount
            : acc,
        0,
      );
      const rnRequired =
        effectiveSetting === "NursingCare"
          ? Math.max(1, rnRequiredFromRoles)
          : rnRequiredFromRoles;

      let ruleHasGap = false;
      const locationLabel = wingMeta?.name ?? rule.name;

      if (effectiveSetting === "NursingCare" && rnFilled < 1) {
        ruleHasGap = true;
        gaps.push({
          kind: "RN_24_7_GAP",
          severity: "Critical",
          ukDateKey,
          shiftBand: rule.shiftBand,
          ruleId: rule.id,
          ruleName: rule.name,
          wingId: rule.wingId,
          wingName: wingMeta?.name ?? null,
          schemeId: rule.schemeId,
          residentId: rule.residentId,
          required: Math.max(1, rnRequired),
          filled: 0,
          shortfall: Math.max(1, rnRequired),
          message: `24/7 RN gap on ${locationLabel} (${rule.shiftBand}, ${ukDateKey}): 0 Registered Nurses assigned.`,
        });
      }

      for (let reqIdx = 0; reqIdx < rule.roleRequirements.length; reqIdx++) {
        const req = rule.roleRequirements[reqIdx]!;
        const filledForRole = coverage.minRoleCounts[reqIdx] ?? 0;
        if (filledForRole < req.minCount) {
          ruleHasGap = true;
          const shortfall = req.minCount - filledForRole;
          const kind: SafeStaffingGapKind = req.isNurseInCharge
            ? "NURSE_IN_CHARGE_MISSING"
            : req.isShiftLeader
              ? "SHIFT_LEADER_MISSING"
              : req.requiresMedsCompetent && effectiveSetting === "ResidentialCare"
                ? "MEDS_LEAD_MISSING"
                : "ROLE_SHORTFALL";
          const severity =
            req.isNurseInCharge ||
            req.requiresNmcPin ||
            isRnOperationalRole(req.operationalRole)
              ? "Critical"
              : "Warning";
          gaps.push({
            kind,
            severity,
            ukDateKey,
            shiftBand: rule.shiftBand,
            ruleId: rule.id,
            ruleName: rule.name,
            wingId: rule.wingId,
            wingName: wingMeta?.name ?? null,
            schemeId: rule.schemeId,
            residentId: rule.residentId,
            required: req.minCount,
            filled: filledForRole,
            shortfall,
            message: `Missing ${shortfall}x ${req.operationalRole} on ${locationLabel} (${rule.shiftBand}, ${ukDateKey}).`,
          });
        }
      }

      if (filledStaffCount < rule.minStaffCount) {
        ruleHasGap = true;
        const shortfall = rule.minStaffCount - filledStaffCount;
        gaps.push({
          kind: "HEADCOUNT_SHORTFALL",
          severity: filledStaffCount === 0 ? "Critical" : "Warning",
          ukDateKey,
          shiftBand: rule.shiftBand,
          ruleId: rule.id,
          ruleName: rule.name,
          wingId: rule.wingId,
          wingName: wingMeta?.name ?? null,
          schemeId: rule.schemeId,
          residentId: rule.residentId,
          required: rule.minStaffCount,
          filled: filledStaffCount,
          shortfall,
          message: `${locationLabel} (${rule.shiftBand}, ${ukDateKey}) has ${filledStaffCount}/${rule.minStaffCount} staff assigned.`,
        });
      }

      wingBandMatrix.push({
        ukDateKey,
        ruleId: rule.id,
        ruleName: rule.name,
        wingId: rule.wingId ?? null,
        wingName: wingMeta?.name ?? null,
        effectiveSetting,
        shiftBand: rule.shiftBand,
        requiredStaff: rule.minStaffCount,
        filledStaff: filledStaffCount,
        rnRequired,
        rnFilled,
        hasGap: ruleHasGap,
      });
    }
  }

  for (const shift of eligibleShifts) {
    const isTwoToOne =
      shift.shiftCategory === "TwoToOne" ||
      Boolean(shift.careType?.includes("2:1"));
    if (!isTwoToOne) continue;
    const shiftDateKey = toUkDateKey(shift.startTime);
    if (shiftDateKey < fromDateKey || shiftDateKey > toDateKey) continue;
    const required = Math.max(2, shift.requiredHeadcount ?? 2);
    const filled = shift.slots.filter(isFilledFloorSlot).length;
    if (filled < required) {
      const wingMeta = shift.wingId ? wingMap.get(shift.wingId) : undefined;
      gaps.push({
        kind: "TWO_TO_ONE_UNDERFILLED",
        severity: "Critical",
        ukDateKey: shiftDateKey,
        shiftBand: "TwoToOne",
        wingId: shift.wingId ?? null,
        wingName: wingMeta?.name ?? null,
        schemeId: shift.schemeId ?? null,
        residentId: shift.targetResidentIds?.[0] ?? null,
        shiftId: shift.id,
        required,
        filled,
        shortfall: required - filled,
        message: `2:1 Dedicated Support shift on ${shiftDateKey} has only ${filled}/${required} staff assigned.`,
      });
    }
  }

  const criticalGaps = gaps.filter((g) => g.severity === "Critical").length;
  return {
    totalGaps: gaps.length,
    criticalGaps,
    warningGaps: gaps.length - criticalGaps,
    gaps,
    wingBandMatrix,
  };
}
