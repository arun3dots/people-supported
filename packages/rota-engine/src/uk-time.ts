export const UK_TIMEZONE = "Europe/London";

export interface UkWallClockParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export interface UkDayBounds {
  ukDateKey: string;
  start: Date;
  end: Date;
}

export interface UkWeekBounds {
  weekStartKey: string;
  weekEndKey: string;
  start: Date;
  end: Date;
}

export interface ShiftDurationInput {
  startTime: Date;
  endTime: Date;
  breakDurationMinutes?: number | null;
  isBreakPaid?: boolean | null;
  isSleepIn?: boolean | null;
  disturbedSleepMinutes?: number | null;
}

export interface ShiftDurationBreakdown {
  grossMinutes: number;
  grossHours: number;
  unpaidBreakMinutes: number;
  wakingMinutes: number;
  wakingHours: number;
  paidMinutes: number;
  paidHours: number;
  sleepInNights: number;
  disturbedSleepMinutes: number;
  disturbedSleepHours: number;
}

const ukPartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: UK_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function toDateInstance(input: Date | string): Date {
  const d = typeof input === "string" ? new Date(input) : new Date(input.getTime());
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid date value: ${String(input)}`);
  }
  return d;
}

function roundHours(minutes: number): number {
  return Math.round((minutes / 60) * 10000) / 10000;
}

export function getUkWallClockParts(dateInput: Date | string): UkWallClockParts {
  const date = toDateInstance(dateInput);
  const parts = ukPartsFormatter.formatToParts(date);
  const getNum = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type)?.value;
    return found ? Number(found) : 0;
  };
  return {
    year: getNum("year"),
    month: getNum("month"),
    day: getNum("day"),
    hour: getNum("hour"),
    minute: getNum("minute"),
    second: getNum("second"),
  };
}

export function getUkOffsetMinutesAtInstant(dateInput: Date | string): number {
  const date = toDateInstance(dateInput);
  const p = getUkWallClockParts(date);
  const localAsUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const wholeSecUtcMs = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((localAsUtcMs - wholeSecUtcMs) / 60000);
}

export function isUkBstAtInstant(dateInput: Date | string): boolean {
  return getUkOffsetMinutesAtInstant(dateInput) === 60;
}

export function toUkDateKey(dateInput: Date | string): string {
  if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const p = getUkWallClockParts(dateInput);
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function formatUkTimeHHmm(dateInput: Date | string): string {
  const p = getUkWallClockParts(dateInput);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

export function parseDateKeyParts(ukDateKey: string): {
  year: number;
  month: number;
  day: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ukDateKey.trim());
  if (!match) {
    throw new Error(`Invalid UK date key (expected YYYY-MM-DD): ${ukDateKey}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error(`Out-of-range UK calendar date key: ${ukDateKey}`);
  }
  return { year, month, day };
}

export function addUkCalendarDaysToKey(ukDateKey: string, days: number): string {
  const { year, month, day } = parseDateKeyParts(ukDateKey);
  const utc = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  return utc.toISOString().slice(0, 10);
}

export function diffUkDateKeysDays(fromDateKey: string, toDateKey: string): number {
  const a = parseDateKeyParts(fromDateKey);
  const b = parseDateKeyParts(toDateKey);
  const aMs = Date.UTC(a.year, a.month - 1, a.day, 12, 0, 0);
  const bMs = Date.UTC(b.year, b.month - 1, b.day, 12, 0, 0);
  return Math.round((bMs - aMs) / (24 * 60 * 60 * 1000));
}

export function getUkDayOfWeek(dateOrKey: Date | string): number {
  const key = toUkDateKey(dateOrKey);
  const { year, month, day } = parseDateKeyParts(key);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
}

export function getUkWeekStartDateKey(dateOrKey: Date | string): string {
  const key = toUkDateKey(dateOrKey);
  const dow = getUkDayOfWeek(key); // 0=Sun, 1=Mon..6=Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  return addUkCalendarDaysToKey(key, offsetToMonday);
}

export function resolveUkWallClockToUtc(
  ukDateKey: string,
  timeStr: string,
  disambiguate: "earlier" | "later" = "earlier",
): Date {
  const { year, month, day } = parseDateKeyParts(ukDateKey);
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(
    timeStr.trim(),
  );
  if (!match) {
    throw new Error(`Invalid UK wall-clock time (expected HH:mm): ${timeStr}`);
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] ? Number(match[3]) : 0;
  const ms = match[4] ? Number(match[4].padEnd(3, "0")) : 0;

  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    throw new Error(`Out-of-range UK wall-clock time: ${timeStr}`);
  }

  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const matchesTarget = (candidate: Date): boolean => {
    const p = getUkWallClockParts(candidate);
    return (
      p.year === year &&
      p.month === month &&
      p.day === day &&
      p.hour === hour &&
      p.minute === minute &&
      p.second === second
    );
  };

  // Europe/London has two possible offsets: BST (+60m, earlier UTC) and GMT (0m, later UTC).
  const candidateBst = new Date(naiveUtcMs - 60 * 60_000);
  const candidateGmt = new Date(naiveUtcMs);
  const bstOk = matchesTarget(candidateBst);
  const gmtOk = matchesTarget(candidateGmt);

  if (bstOk && gmtOk) {
    return disambiguate === "later" ? candidateGmt : candidateBst;
  }
  if (bstOk) return candidateBst;
  if (gmtOk) return candidateGmt;

  // Non-existent Spring Forward gap (01:00..01:59): advance 1h into BST (02:00..02:59 BST = naiveUtcMs).
  return candidateGmt;
}

export function getUkDayBounds(dateOrKey: Date | string): UkDayBounds {
  const ukDateKey = toUkDateKey(dateOrKey);
  return {
    ukDateKey,
    start: resolveUkWallClockToUtc(ukDateKey, "00:00:00.000", "earlier"),
    end: resolveUkWallClockToUtc(ukDateKey, "23:59:59.999", "later"),
  };
}

export function getUkRangeExclusiveEnd(toDateKey: string): Date {
  return getUkDayBounds(addUkCalendarDaysToKey(toUkDateKey(toDateKey), 1)).start;
}

export function getUkWeekBounds(dateOrKey: Date | string): UkWeekBounds {
  const weekStartKey = getUkWeekStartDateKey(dateOrKey);
  const weekEndKey = addUkCalendarDaysToKey(weekStartKey, 6);
  return {
    weekStartKey,
    weekEndKey,
    start: getUkDayBounds(weekStartKey).start,
    end: getUkDayBounds(weekEndKey).end,
  };
}

export function getFullDayLeaveBounds(
  startDate: Date | string,
  endDate: Date | string,
): { start: Date; end: Date } {
  const startBounds = getUkDayBounds(startDate);
  const endBounds = getUkDayBounds(endDate);
  return {
    start: startBounds.start,
    end: endBounds.end,
  };
}

export function resolveShiftWindowUtc(
  ukDateKey: string,
  startHHmm: string,
  endHHmm: string,
): { startTime: Date; endTime: Date; spansOvernight: boolean } {
  const toMinutes = (hhmm: string): number => {
    const m = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
    if (!m) throw new Error(`Invalid HH:mm time: ${hhmm}`);
    return Number(m[1]) * 60 + Number(m[2]);
  };
  const spansOvernight = toMinutes(endHHmm) <= toMinutes(startHHmm);
  const endDateKey = spansOvernight
    ? addUkCalendarDaysToKey(ukDateKey, 1)
    : ukDateKey;
  return {
    startTime: resolveUkWallClockToUtc(ukDateKey, startHHmm, "earlier"),
    endTime: resolveUkWallClockToUtc(endDateKey, endHHmm, "later"),
    spansOvernight,
  };
}

export function rangesOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();
}

export function rangesIntersectInclusive(
  shiftStart: Date,
  shiftEnd: Date,
  rangeFrom: Date,
  rangeTo: Date,
): boolean {
  return (
    shiftStart.getTime() <= rangeTo.getTime() &&
    shiftEnd.getTime() >= rangeFrom.getTime()
  );
}

export function overlapDurationMinutes(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): number {
  const startMs = Math.max(aStart.getTime(), bStart.getTime());
  const endMs = Math.min(aEnd.getTime(), bEnd.getTime());
  if (endMs <= startMs) return 0;
  return (endMs - startMs) / 60_000;
}

export function calculateShiftDurationBreakdown(
  input: ShiftDurationInput,
): ShiftDurationBreakdown {
  const grossMinutes = Math.max(
    0,
    (input.endTime.getTime() - input.startTime.getTime()) / 60_000,
  );
  const breakMinutes = Math.max(0, input.breakDurationMinutes ?? 0);
  const isSleepIn = Boolean(input.isSleepIn);
  const disturbedSleepMinutes = isSleepIn
    ? Math.max(0, Math.min(grossMinutes, input.disturbedSleepMinutes ?? 0))
    : 0;

  if (isSleepIn) {
    return {
      grossMinutes,
      grossHours: roundHours(grossMinutes),
      unpaidBreakMinutes: 0,
      wakingMinutes: disturbedSleepMinutes,
      wakingHours: roundHours(disturbedSleepMinutes),
      paidMinutes: disturbedSleepMinutes,
      paidHours: roundHours(disturbedSleepMinutes),
      sleepInNights: grossMinutes > 0 ? 1 : 0,
      disturbedSleepMinutes,
      disturbedSleepHours: roundHours(disturbedSleepMinutes),
    };
  }

  const unpaidBreakMinutes = input.isBreakPaid
    ? 0
    : Math.min(grossMinutes, breakMinutes);
  const wakingMinutes = Math.max(0, grossMinutes - unpaidBreakMinutes);
  const paidMinutes = wakingMinutes;

  return {
    grossMinutes,
    grossHours: roundHours(grossMinutes),
    unpaidBreakMinutes,
    wakingMinutes,
    wakingHours: roundHours(wakingMinutes),
    paidMinutes,
    paidHours: roundHours(paidMinutes),
    sleepInNights: 0,
    disturbedSleepMinutes: 0,
    disturbedSleepHours: 0,
  };
}
