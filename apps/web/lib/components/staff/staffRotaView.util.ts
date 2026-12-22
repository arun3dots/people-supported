import { differenceInMinutes } from "date-fns";
import type { Shift } from "../../types/shifts";
import {
  formatUkTime,
  getLocalCalendarDateString,
  getUkDateString,
} from "../../utils/uk-date-time";

export function calcShiftHoursSummary(list?: Shift[]): {
  hours: number;
  count: number;
} {
  let mins = 0;
  let count = 0;
  (list ?? []).forEach((s) => {
    const start = new Date(s.startTime || s.rawStartTime || "");
    const end = new Date(s.endTime || s.rawEndTime || "");
    if (!isNaN(start.getTime()) && !isNaN(end.getTime()) && end > start) {
      mins += differenceInMinutes(end, start);
      count++;
    }
  });
  return { hours: Math.round((mins / 60) * 10) / 10, count };
}

export function formatStaffShiftCardTime(shift: Shift): string {
  const sStart = new Date(shift.startTime || shift.rawStartTime || "");
  const sEnd = new Date(shift.endTime || shift.rawEndTime || "");
  if (!isNaN(sStart.getTime()) && !isNaN(sEnd.getTime())) {
    return `${formatUkTime(sStart)}–${formatUkTime(sEnd)}`;
  }
  if (shift.formattedStartTime && shift.formattedEndTime) {
    return `${shift.formattedStartTime}–${shift.formattedEndTime}`.replace(
      /\s*(AM|PM|am|pm)/g,
      "",
    );
  }
  return shift.timingFormatted
    ? shift.timingFormatted.replace(/\s*(AM|PM|am|pm)/g, "")
    : "07:45–20:15";
}

export function resolveStaffShiftDisplayMeta(
  shift: Shift,
  day: Date,
  now: Date,
): { statusLabel: string; statusBadgeClass: string } {
  const shiftStart = new Date(shift.startTime || shift.rawStartTime || "");
  const shiftEnd = new Date(shift.endTime || shift.rawEndTime || "");
  const isPastDay = getLocalCalendarDateString(day) < getUkDateString(now);
  const isPastShift =
    (!isNaN(shiftEnd.getTime()) && shiftEnd.getTime() < now.getTime()) ||
    isPastDay;
  const isDraft = shift.status === "Draft";
  const isCancelled = shift.status === "Cancelled";
  const isAbsent = shift.status === "Absent";
  const isCompleted =
    shift.status === "Completed" ||
    Boolean(shift.currentLog?.status === "Completed");

  let statusLabel = "Scheduled";
  if (isDraft) statusLabel = "Draft";
  else if (isCancelled) statusLabel = "Cancelled";
  else if (isAbsent) statusLabel = "Absent";
  else if (isPastShift) {
    if (isCompleted) {
      let hw = (shift as { actualHoursWorked?: number | null })
        ?.actualHoursWorked;
      if (hw === undefined || hw === null) {
        const logStart = shift.currentLog?.actualStartTime
          ? new Date(shift.currentLog.actualStartTime).getTime()
          : shiftStart.getTime();
        const logEnd = shift.currentLog?.actualEndTime
          ? new Date(shift.currentLog.actualEndTime).getTime()
          : shiftEnd.getTime();
        hw = Math.max(
          0,
          Math.round(((logEnd - logStart) / (1000 * 60 * 60)) * 10) / 10,
        );
      }
      statusLabel = `Completed (${hw === 1 ? "1 hr" : `${hw} hrs`})`;
    } else {
      statusLabel =
        shift.status === "Missed" || !shift.isStarted
          ? "Missed"
          : shift.status || "Missed";
    }
  } else if (shift.isStarted) {
    statusLabel = "In Progress";
  }

  const statusBadgeClass = isDraft
    ? "bg-amber-50 text-amber-800 border-amber-200"
    : statusLabel.startsWith("Completed")
      ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
      : statusLabel === "Missed"
        ? "bg-rose-50 text-rose-700 border-rose-200"
        : statusLabel === "Absent"
          ? "bg-amber-50 text-amber-800 border-amber-200"
          : statusLabel === "Cancelled"
            ? "bg-slate-100 text-slate-600 border-slate-200"
            : "bg-emerald-50 text-emerald-700 border-emerald-200/80";

  return { statusLabel, statusBadgeClass };
}
