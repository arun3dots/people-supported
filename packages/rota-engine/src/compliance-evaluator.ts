import type {
  BranchCompliancePolicy,
  CandidateSlotInput,
  CandidateStaffInput,
  ComplianceEvaluationResult,
  ComplianceFinding,
  ComplianceRuleCode,
  EnforcementLevel,
  ExistingShiftWindowInput,
} from "./types";
import {
  DEFAULT_BRANCH_COMPLIANCE_POLICY,
  DEFAULT_RULE_ENFORCEMENT,
  isWorkingShift,
} from "./setting-defaults";
import { getUkDayBounds, rangesOverlap } from "./uk-time";
import {
  calculateWorkedHoursInRange,
  checkSoftUnavailability,
  checkWeeklyRestCompliance,
  filterActiveWorkingShifts,
  findApprovedLeaveClash,
  getCandidateUkWeeks,
} from "./compliance-helpers";
import { evaluateCredentialCompliance } from "./compliance-credentials";

export interface EvaluateAssignmentComplianceInput {
  staff: CandidateStaffInput;
  slot: CandidateSlotInput;
  policy?: Partial<BranchCompliancePolicy>;
  actorUserId?: string;
  referenceNow?: Date;
  wtrReferenceWeeks?: number;
}

function resolveEnforcement(
  code: ComplianceRuleCode,
  policy: BranchCompliancePolicy,
): EnforcementLevel {
  return policy.ruleOverrides?.[code] ?? DEFAULT_RULE_ENFORCEMENT[code];
}

function buildResult(
  findings: ComplianceFinding[],
): ComplianceEvaluationResult {
  const hardBlocks = findings.filter((f) => f.level === "HardBlock");
  const overridesRequired = findings.filter(
    (f) => f.level === "OverrideWithReason",
  );
  const advisories = findings.filter((f) => f.level === "Advisory");

  return {
    allowed: hardBlocks.length === 0,
    requiresOverrideReason: overridesRequired.length > 0,
    hardBlocks,
    overridesRequired,
    advisories,
    findings,
  };
}

export function evaluateAssignmentCompliance(
  input: EvaluateAssignmentComplianceInput,
): ComplianceEvaluationResult {
  const { staff, slot, actorUserId } = input;
  const policy: BranchCompliancePolicy = {
    ...DEFAULT_BRANCH_COMPLIANCE_POLICY,
    ...input.policy,
    ruleOverrides: {
      ...DEFAULT_BRANCH_COMPLIANCE_POLICY.ruleOverrides,
      ...input.policy?.ruleOverrides,
    },
  };
  const now = input.referenceNow ?? new Date();
  const warningDays = policy.expiringSoonWarningDays ?? 30;
  const warningCutoffMs =
    slot.endTime.getTime() + warningDays * 24 * 60 * 60 * 1000;
  const findings: ComplianceFinding[] = [];

  const pushFinding = (
    code: ComplianceRuleCode,
    message: string,
    metadata?: Record<string, unknown>,
    explicitLevel?: EnforcementLevel,
  ): void => {
    const level = explicitLevel ?? resolveEnforcement(code, policy);
    if (level === "Disabled") return;
    findings.push({ code, level, message, metadata });
  };

  const candidateIsWorking = isWorkingShift(slot.shiftCategory, slot.careType);
  const existingWorking = filterActiveWorkingShifts(
    staff.existingShifts ?? [],
    slot.shiftId,
  );

  // 1. Shift overlap / Off-Rest Day clash (null-safe)
  if (candidateIsWorking) {
    const overlapping = existingWorking.find((s) =>
      rangesOverlap(slot.startTime, slot.endTime, s.startTime, s.endTime),
    );
    if (overlapping) {
      pushFinding(
        "SHIFT_OVERLAP",
        `${staff.fullName} already has an overlapping shift assigned.`,
        { conflictingShiftId: overlapping.shiftId },
      );
    }
  } else {
    const dayBounds = getUkDayBounds(slot.startTime);
    const workingOnSameDay = existingWorking.find((s) =>
      rangesOverlap(s.startTime, s.endTime, dayBounds.start, dayBounds.end),
    );
    if (workingOnSameDay) {
      pushFinding(
        "SHIFT_OVERLAP",
        `${staff.fullName} has a working shift on this day and cannot also be scheduled for Off / Rest Day.`,
        { conflictingShiftId: workingOnSameDay.shiftId },
      );
    }
  }

  // 2. Approved Leave clash
  const leaveClash = findApprovedLeaveClash(
    staff.leaves ?? [],
    slot.startTime,
    slot.endTime,
  );
  if (leaveClash) {
    pushFinding(
      "APPROVED_LEAVE_CLASH",
      `${staff.fullName} has approved leave overlapping this shift.`,
      { leaveId: leaveClash.id },
    );
  }

  // 3. Manager / Actor self-assignment
  if (actorUserId && actorUserId === staff.userId) {
    const selfAssignLevel: EnforcementLevel = policy.allowManagerSelfAssign
      ? resolveEnforcement("MANAGER_SELF_ASSIGNMENT", policy)
      : "HardBlock";
    pushFinding(
      "MANAGER_SELF_ASSIGNMENT",
      policy.allowManagerSelfAssign
        ? `${staff.fullName} is self-assigning to this shift (permitted and audited).`
        : "Self-assignment is disabled by branch rota policy.",
      { actorUserId },
      selfAssignLevel,
    );
  }

  if (!candidateIsWorking) {
    return buildResult(findings);
  }

  const candidateAsExisting: ExistingShiftWindowInput = {
    shiftId: slot.shiftId ?? "__candidate__",
    startTime: slot.startTime,
    endTime: slot.endTime,
    shiftCategory: slot.shiftCategory,
    careType: slot.careType,
    breakDurationMinutes: slot.breakDurationMinutes,
    isBreakPaid: slot.isBreakPaid,
    isSleepIn: slot.isSleepIn ?? slot.shiftCategory === "SleepIn",
  };
  const allWorking = [...existingWorking, candidateAsExisting];

  // 4-7. RTW, Student Visa Cap, NMC PIN, Safeguarding, Certifications & DBS
  evaluateCredentialCompliance({
    staff,
    slot,
    allWorking,
    policy,
    now,
    warningDays,
    warningCutoffMs,
    pushFinding,
  });

  // 8. WTR 11h daily rest (report worst/shortest gap), 24h/48h weekly rest, and 48h rolling average
  let shortestRestViolation: {
    direction: "before" | "after";
    adjacentShiftId: string;
    restHours: number;
  } | null = null;
  for (const existing of existingWorking) {
    if (
      rangesOverlap(
        slot.startTime,
        slot.endTime,
        existing.startTime,
        existing.endTime,
      )
    ) {
      continue;
    }
    const gapBeforeHrs =
      (slot.startTime.getTime() - existing.endTime.getTime()) / 3_600_000;
    const gapAfterHrs =
      (existing.startTime.getTime() - slot.endTime.getTime()) / 3_600_000;
    if (
      gapBeforeHrs >= 0 &&
      gapBeforeHrs < 11 &&
      (!shortestRestViolation || gapBeforeHrs < shortestRestViolation.restHours)
    ) {
      shortestRestViolation = {
        direction: "before",
        adjacentShiftId: existing.shiftId,
        restHours: gapBeforeHrs,
      };
    }
    if (
      gapAfterHrs >= 0 &&
      gapAfterHrs < 11 &&
      (!shortestRestViolation || gapAfterHrs < shortestRestViolation.restHours)
    ) {
      shortestRestViolation = {
        direction: "after",
        adjacentShiftId: existing.shiftId,
        restHours: gapAfterHrs,
      };
    }
  }
  if (shortestRestViolation) {
    const rounded = Math.round(shortestRestViolation.restHours * 100) / 100;
    pushFinding(
      "WTR_DAILY_REST_11H",
      `${staff.fullName} has only ${Math.round(shortestRestViolation.restHours * 10) / 10}h rest ${shortestRestViolation.direction} this shift (UK WTR requires 11h).`,
      {
        adjacentShiftId: shortestRestViolation.adjacentShiftId,
        restHours: rounded,
      },
    );
  }

  const weeklyRest = checkWeeklyRestCompliance(allWorking, slot.endTime);
  if (weeklyRest.breached) {
    pushFinding(
      "WTR_WEEKLY_REST_24H",
      `${staff.fullName} lacks statutory weekly rest (24h in 7 days or 48h in 14 days).`,
      weeklyRest,
    );
  }

  if (!staff.wtrOptOut) {
    const refWeeks = Math.max(1, Math.min(17, input.wtrReferenceWeeks ?? 17));
    const windowStart = new Date(
      slot.endTime.getTime() - refWeeks * 7 * 24 * 60 * 60 * 1000,
    );
    const totalHours = calculateWorkedHoursInRange(
      allWorking,
      windowStart,
      slot.endTime,
      "waking",
    );
    const avgWeeklyHours = Math.round((totalHours / refWeeks) * 100) / 100;
    if (avgWeeklyHours > 48) {
      pushFinding(
        "WTR_MAX_48H_WEEKLY_AVG",
        `${staff.fullName}'s ${refWeeks}-week average reaches ${avgWeeklyHours}h/week (>48h without WTR opt-out).`,
        { averageWeeklyHours: avgWeeklyHours, referenceWeeks: refWeeks },
      );
    }
  }

  // 9. Contracted weekly hours advisory (check every UK week spanned by candidate)
  if (staff.contractedHoursPerWeek != null && staff.contractedHoursPerWeek > 0) {
    for (const week of getCandidateUkWeeks(slot.startTime, slot.endTime)) {
      const projectedWaking = calculateWorkedHoursInRange(
        allWorking,
        week.start,
        week.endExclusive,
        "waking",
      );
      if (projectedWaking > staff.contractedHoursPerWeek) {
        pushFinding(
          "CONTRACTED_HOURS_EXCEEDED",
          `${staff.fullName} is projected for ${projectedWaking}h vs ${staff.contractedHoursPerWeek}h contracted (+${Math.round((projectedWaking - staff.contractedHoursPerWeek) * 100) / 100}h overtime).`,
          {
            weekStartKey: week.weekStartKey,
            projectedWakingHours: projectedWaking,
            contractedHoursPerWeek: staff.contractedHoursPerWeek,
          },
        );
        break;
      }
    }
  }

  // 10. Soft availability advisory
  const unavailable = checkSoftUnavailability(
    staff.availabilities ?? [],
    slot.startTime,
    slot.endTime,
  );
  if (unavailable) {
    pushFinding(
      "STAFF_SOFT_UNAVAILABLE",
      `${staff.fullName} marked themselves unavailable for this period.`,
      { kind: unavailable.kind },
    );
  }

  return buildResult(findings);
}
