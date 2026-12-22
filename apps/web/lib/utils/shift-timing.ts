import { getUkDateString, formatUkTime } from "./uk-date-time";

export const DEFAULT_EARLY_CLOCK_IN_MINUTES = 15;

export interface ShiftClockInEligibility {
  canClockIn: boolean;
  isToday: boolean;
  isTimeReached: boolean;
  isStarted: boolean;
  isEnded: boolean;
  isDraft: boolean;
  earlyClockInMinutes: number;
  reason?: string;
  formattedStartTime?: string;
  formattedEndTime?: string;
  formattedEarliestClockIn?: string;
}

export function getShiftClockInEligibility(
  shift?: {
    startTime?: string | Date | null;
    endTime?: string | Date | null;
    isStarted?: boolean;
    status?: string | null;
  } | null,
  earlyClockInMinutes = DEFAULT_EARLY_CLOCK_IN_MINUTES,
): ShiftClockInEligibility {
  const safeEarlyMinutes = Math.max(0, earlyClockInMinutes);

  if (!shift || !shift.startTime) {
    return {
      canClockIn: false,
      isToday: false,
      isTimeReached: false,
      isStarted: false,
      isEnded: false,
      isDraft: false,
      earlyClockInMinutes: safeEarlyMinutes,
      reason: "No shift scheduled for today.",
    };
  }

  const now = new Date();
  const startTime = new Date(shift.startTime);
  const endTime = shift.endTime ? new Date(shift.endTime) : null;

  if (Number.isNaN(startTime.getTime())) {
    return {
      canClockIn: false,
      isToday: false,
      isTimeReached: false,
      isStarted: false,
      isEnded: false,
      isDraft: false,
      earlyClockInMinutes: safeEarlyMinutes,
      reason: "Invalid shift time.",
    };
  }

  const earliestClockInDate = new Date(
    startTime.getTime() - safeEarlyMinutes * 60 * 1000,
  );
  const todayUkStr = getUkDateString(now);
  const shiftDateUkStr = getUkDateString(startTime);
  const earliestUkStr = getUkDateString(earliestClockInDate);
  const isToday = shiftDateUkStr === todayUkStr;
  const isEnded =
    endTime && !Number.isNaN(endTime.getTime())
      ? now.getTime() > endTime.getTime()
      : false;
  const isTimeReached = now.getTime() >= earliestClockInDate.getTime();
  const isOngoingOvernight =
    endTime !== null &&
    !Number.isNaN(endTime.getTime()) &&
    now.getTime() >= startTime.getTime() &&
    now.getTime() <= endTime.getTime();
  const isWithinDayOrEarlyEdge =
    isToday ||
    isOngoingOvernight ||
    (earliestUkStr === todayUkStr && now.getTime() >= earliestClockInDate.getTime());
  const isStarted = Boolean(shift.isStarted);
  const isDraft = shift.status === "Draft";
  const formattedStartTime = formatUkTime(startTime);
  const formattedEndTime =
    endTime && !Number.isNaN(endTime.getTime())
      ? formatUkTime(endTime)
      : undefined;
  const formattedEarliestClockIn = formatUkTime(earliestClockInDate);

  if (isDraft) {
    return {
      canClockIn: false,
      isToday,
      isTimeReached,
      isStarted,
      isEnded,
      isDraft,
      earlyClockInMinutes: safeEarlyMinutes,
      reason: "Shift is in draft status and has not been published yet.",
      formattedStartTime,
      formattedEndTime,
      formattedEarliestClockIn,
    };
  }

  if (!isWithinDayOrEarlyEdge) {
    return {
      canClockIn: false,
      isToday,
      isTimeReached,
      isStarted,
      isEnded,
      isDraft,
      earlyClockInMinutes: safeEarlyMinutes,
      reason: "Shift is not scheduled for today.",
      formattedStartTime,
      formattedEndTime,
      formattedEarliestClockIn,
    };
  }

  if (isStarted) {
    return {
      canClockIn: false,
      isToday,
      isTimeReached,
      isStarted,
      isEnded,
      isDraft,
      earlyClockInMinutes: safeEarlyMinutes,
      reason: "Shift has already started.",
      formattedStartTime,
      formattedEndTime,
      formattedEarliestClockIn,
    };
  }

  if (isEnded) {
    return {
      canClockIn: false,
      isToday,
      isTimeReached,
      isStarted,
      isEnded,
      isDraft,
      earlyClockInMinutes: safeEarlyMinutes,
      reason: "Shift has already ended.",
      formattedStartTime,
      formattedEndTime,
      formattedEarliestClockIn,
    };
  }

  if (!isTimeReached) {
    return {
      canClockIn: false,
      isToday,
      isTimeReached,
      isStarted,
      isEnded,
      isDraft,
      earlyClockInMinutes: safeEarlyMinutes,
      reason:
        safeEarlyMinutes > 0
          ? `Clock in opens at ${formattedEarliestClockIn} (${safeEarlyMinutes}m before ${formattedStartTime})`
          : `Clock in available at ${formattedStartTime}`,
      formattedStartTime,
      formattedEndTime,
      formattedEarliestClockIn,
    };
  }

  return {
    canClockIn: true,
    isToday,
    isTimeReached,
    isStarted,
    isEnded,
    isDraft,
    earlyClockInMinutes: safeEarlyMinutes,
    formattedStartTime,
    formattedEndTime,
    formattedEarliestClockIn,
  };
}
