import type {
  ExistingShiftWindowInput,
  StaffAvailabilityInput,
  StaffCertificationInput,
  StaffLeaveInput,
  StaffTrainingInput,
} from "./types";
import { isWorkingShift } from "./setting-defaults";
import {
  addUkCalendarDaysToKey,
  calculateShiftDurationBreakdown,
  diffUkDateKeysDays,
  getFullDayLeaveBounds,
  getUkDayOfWeek,
  getUkRangeExclusiveEnd,
  getUkWeekBounds,
  overlapDurationMinutes,
  rangesOverlap,
  resolveShiftWindowUtc,
  toUkDateKey,
} from "./uk-time";

export const NMC_PIN_PATTERN = /^\d{2}[A-Z]\d{4}[A-Z]$/;

const VALID_DBS_STATUSES = new Set(["clear", "verified"]);
const VALID_CERT_STATUSES = new Set(["valid", "active", "expiring soon"]);
const VALID_RTW_STATUSES = new Set(["verified"]);

export function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isValidNmcPin(pin?: string | null): boolean {
  if (!pin) return false;
  return NMC_PIN_PATTERN.test(pin.trim().toUpperCase());
}

export function isDbsStatusValid(status?: string | null): boolean {
  if (!status) return false;
  return VALID_DBS_STATUSES.has(normalizeText(status));
}

export function isRtwStatusValid(status?: string | null): boolean {
  if (!status) return false;
  return VALID_RTW_STATUSES.has(normalizeText(status));
}

export function isCertStatusValid(status?: string | null): boolean {
  if (!status) return false;
  return VALID_CERT_STATUSES.has(normalizeText(status));
}

export function filterActiveWorkingShifts(
  existingShifts: readonly ExistingShiftWindowInput[],
  excludedShiftId?: string,
): ExistingShiftWindowInput[] {
  return existingShifts.filter((s) => {
    if (excludedShiftId && s.shiftId === excludedShiftId) return false;
    if (s.status && normalizeText(s.status) === "cancelled") return false;
    return isWorkingShift(s.shiftCategory, s.careType);
  });
}

export function resolveLeaveWindow(leave: StaffLeaveInput): {
  start: Date;
  end: Date;
} {
  if (leave.isPartialDay && leave.startTime && leave.endTime) {
    return { start: leave.startTime, end: leave.endTime };
  }
  return getFullDayLeaveBounds(leave.startDate, leave.endDate);
}

export function findApprovedLeaveClash(
  leaves: readonly StaffLeaveInput[],
  shiftStart: Date,
  shiftEnd: Date,
): StaffLeaveInput | null {
  for (const leave of leaves) {
    if (normalizeText(leave.status) !== "approved") continue;
    const window = resolveLeaveWindow(leave);
    if (rangesOverlap(shiftStart, shiftEnd, window.start, window.end)) {
      return leave;
    }
  }
  return null;
}

export function hasMatchingCertificationOrTraining(
  requirement: string,
  certifications: readonly StaffCertificationInput[],
  trainings: readonly StaffTrainingInput[],
  atDate: Date,
): boolean {
  const target = normalizeText(requirement);
  if (!target) return true;

  const matches = (candidate: string): boolean => {
    const norm = normalizeText(candidate);
    if (!norm) return false;
    return norm === target || norm.includes(target) || target.includes(norm);
  };

  for (const cert of certifications) {
    if (!isCertStatusValid(cert.status)) continue;
    if (cert.expiryDate.getTime() < atDate.getTime()) continue;
    if (matches(cert.name)) return true;
    if (cert.skills?.some((skill) => matches(skill))) return true;
  }

  for (const training of trainings) {
    if (training.expiryDate.getTime() < atDate.getTime()) continue;
    if (matches(training.type)) return true;
  }

  return false;
}

export function calculateWorkedHoursInRange(
  shifts: readonly ExistingShiftWindowInput[],
  rangeStart: Date,
  rangeEnd: Date,
  mode: "visa" | "waking",
): number {
  let totalMinutes = 0;
  for (const s of shifts) {
    const overlapMin = overlapDurationMinutes(
      s.startTime,
      s.endTime,
      rangeStart,
      rangeEnd,
    );
    if (overlapMin <= 0) continue;
    const totalShiftMin = Math.max(
      1,
      (s.endTime.getTime() - s.startTime.getTime()) / 60_000,
    );
    const ratio = overlapMin / totalShiftMin;

    if (mode === "visa") {
      const breakdown = calculateShiftDurationBreakdown({
        startTime: s.startTime,
        endTime: s.endTime,
        breakDurationMinutes: s.breakDurationMinutes,
        isBreakPaid: s.isBreakPaid,
        isSleepIn: false,
      });
      totalMinutes += breakdown.wakingMinutes * ratio;
    } else {
      const breakdown = calculateShiftDurationBreakdown({
        startTime: s.startTime,
        endTime: s.endTime,
        breakDurationMinutes: s.breakDurationMinutes,
        isBreakPaid: s.isBreakPaid,
        isSleepIn: s.isSleepIn ?? s.shiftCategory === "SleepIn",
      });
      totalMinutes += breakdown.wakingMinutes * ratio;
    }
  }
  return Math.round((totalMinutes / 60) * 100) / 100;
}

export function computeMaxRestGapsInWindow(
  intervals: ReadonlyArray<{ startTime: Date; endTime: Date }>,
  winStart: Date,
  winEnd: Date,
): { maxGapHours: number; gapsAtLeast24h: number } {
  const clipped = intervals
    .map((i) => ({
      start: Math.max(i.startTime.getTime(), winStart.getTime()),
      end: Math.min(i.endTime.getTime(), winEnd.getTime()),
    }))
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const item of clipped) {
    const last = merged[merged.length - 1];
    if (!last || item.start > last.end) {
      merged.push({ ...item });
    } else if (item.end > last.end) {
      last.end = item.end;
    }
  }

  const gapMsList: number[] = [];
  let cursor = winStart.getTime();
  for (const block of merged) {
    if (block.start > cursor) {
      gapMsList.push(block.start - cursor);
    }
    cursor = Math.max(cursor, block.end);
  }
  if (winEnd.getTime() > cursor) {
    gapMsList.push(winEnd.getTime() - cursor);
  }

  let maxGapHours = 0;
  let gapsAtLeast24h = 0;
  for (const ms of gapMsList) {
    const hours = ms / (1000 * 60 * 60);
    if (hours > maxGapHours) maxGapHours = hours;
    if (hours >= 24) {
      gapsAtLeast24h += Math.floor(hours / 24);
    }
  }

  return {
    maxGapHours: Math.round(maxGapHours * 100) / 100,
    gapsAtLeast24h,
  };
}

export function checkWeeklyRestCompliance(
  workingShiftsWithCandidate: ReadonlyArray<{ startTime: Date; endTime: Date }>,
  candidateEnd: Date,
): {
  breached: boolean;
  maxGap7dHours: number;
  maxGap14dHours: number;
  gapsAtLeast24hIn14d: number;
} {
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;

  const evaluateAtAnchor = (anchor: Date) => {
    const res7 = computeMaxRestGapsInWindow(
      workingShiftsWithCandidate,
      new Date(anchor.getTime() - sevenDaysMs),
      anchor,
    );
    const res14 = computeMaxRestGapsInWindow(
      workingShiftsWithCandidate,
      new Date(anchor.getTime() - fourteenDaysMs),
      anchor,
    );
    const compliant =
      res7.maxGapHours >= 24 ||
      res14.maxGapHours >= 48 ||
      res14.gapsAtLeast24h >= 2;
    return {
      breached: !compliant,
      maxGap7dHours: res7.maxGapHours,
      maxGap14dHours: res14.maxGapHours,
      gapsAtLeast24hIn14d: res14.gapsAtLeast24h,
    };
  };

  const primary = evaluateAtAnchor(candidateEnd);
  if (primary.breached) return primary;

  // Also check subsequent shifts within +14d so inserting a shift between two
  // already-scheduled weeks cannot silently bridge a 13+ day stretch without rest.
  const forwardHorizonMs = candidateEnd.getTime() + fourteenDaysMs;
  const futureAnchors = workingShiftsWithCandidate
    .filter(
      (s) =>
        s.endTime.getTime() > candidateEnd.getTime() &&
        s.endTime.getTime() <= forwardHorizonMs,
    )
    .sort((a, b) => a.endTime.getTime() - b.endTime.getTime());

  for (const shift of futureAnchors) {
    const res = evaluateAtAnchor(shift.endTime);
    if (res.breached) return res;
  }

  return primary;
}

export function checkSoftUnavailability(
  availabilities: readonly StaffAvailabilityInput[],
  shiftStart: Date,
  shiftEnd: Date,
): StaffAvailabilityInput | null {
  if (availabilities.length === 0) return null;
  const effectiveEnd = new Date(Math.max(shiftStart.getTime(), shiftEnd.getTime() - 1));
  const startDateKey = toUkDateKey(shiftStart);
  const endDateKey = toUkDateKey(effectiveEnd);
  const prevDateKey = addUkCalendarDaysToKey(startDateKey, -1);
  const spannedDays = Math.max(0, diffUkDateKeysDays(startDateKey, endDateKey));

  const getApplicableForDate = (ukDateKey: string): StaffAvailabilityInput[] => {
    const ukDow = getUkDayOfWeek(ukDateKey);
    const dateOverrides = availabilities.filter(
      (a) =>
        a.kind === "DateOverride" &&
        a.specificDate != null &&
        toUkDateKey(a.specificDate) === ukDateKey,
    );
    return dateOverrides.length > 0
      ? dateOverrides
      : availabilities.filter(
          (a) => a.kind === "RecurringWeekly" && a.dayOfWeek === ukDow,
        );
  };

  // Check overnight unavailability windows starting on the previous UK calendar day
  for (const entry of getApplicableForDate(prevDateKey)) {
    if (entry.preference !== "Unavailable" || !entry.startTime || !entry.endTime) continue;
    const window = resolveShiftWindowUtc(prevDateKey, entry.startTime, entry.endTime);
    if (window.spansOvernight && rangesOverlap(shiftStart, shiftEnd, window.startTime, window.endTime)) {
      return entry;
    }
  }

  for (let offset = 0; offset <= spannedDays; offset++) {
    const ukDateKey = addUkCalendarDaysToKey(startDateKey, offset);
    for (const entry of getApplicableForDate(ukDateKey)) {
      if (entry.preference !== "Unavailable") continue;
      if (!entry.startTime || !entry.endTime) return entry;
      const window = resolveShiftWindowUtc(ukDateKey, entry.startTime, entry.endTime);
      if (rangesOverlap(shiftStart, shiftEnd, window.startTime, window.endTime)) {
        return entry;
      }
    }
  }
  return null;
}

export function getCandidateUkWeeks(
  startTime: Date,
  endTime: Date,
): Array<{ weekStartKey: string; start: Date; end: Date; endExclusive: Date }> {
  const effectiveEnd = new Date(Math.max(startTime.getTime(), endTime.getTime() - 1));
  const startWeek = getUkWeekBounds(startTime);
  const endWeek = getUkWeekBounds(effectiveEnd);
  const weeks: Array<{ weekStartKey: string; start: Date; end: Date; endExclusive: Date }> = [];
  let cursorKey = startWeek.weekStartKey;
  while (cursorKey <= endWeek.weekStartKey) {
    const bounds = getUkWeekBounds(cursorKey);
    weeks.push({
      weekStartKey: bounds.weekStartKey,
      start: bounds.start,
      end: bounds.end,
      endExclusive: getUkRangeExclusiveEnd(bounds.weekEndKey),
    });
    cursorKey = addUkCalendarDaysToKey(cursorKey, 7);
  }
  return weeks;
}
