import {
  addUkCalendarDaysToKey,
  calculateShiftDurationBreakdown,
  getSettingTerminology,
  getUkDayOfWeek,
  getUkWallClockParts,
  getUkWeekStartDateKey,
  toUkDateKey,
  type CareSetting,
  type SettingTerminology,
  type ShiftBand,
  type ShiftCategory,
} from "@repo/rota-engine";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";
import type {
  ShiftRoleSlotItem,
  StaffAvailabilityItem,
} from "../../../../../../lib/types/rota";

export interface WorkspaceDayColumn {
  key: string;
  dateStr: string;
  dayName: string;
  dayNumber: string;
  dayOfWeek: number;
}

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const CARE_SETTING_META: Record<
  CareSetting,
  { label: string; badgeClass: string; description: string }
> = {
  SupportedLiving: {
    label: "Supported Living",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    description: "Properties, schemes, 1:1 / 2:1 commissioned hours & sleep-ins",
  },
  ResidentialCare: {
    label: "Residential Care",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    description: "Units / wings, shift leaders, meds leads & floor coverage",
  },
  NursingCare: {
    label: "Nursing Care",
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
    description: "24/7 RN-in-Charge cover, NMC PIN compliance & HCA floor teams",
  },
  DualRegistered: {
    label: "Dual Registered",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
    description: "Mixed Nursing & Residential wings with per-wing setting overrides",
  },
};

export const SHIFT_CATEGORY_LABELS: Record<ShiftCategory, string> = {
  SharedCore: "Shared Core",
  OneToOne: "1:1 Support",
  TwoToOne: "2:1 Support",
  SleepIn: "Sleep-In",
  WakingNight: "Waking Night",
  NursingFloor: "Nursing Floor",
  ResidentialFloor: "Residential Floor",
  Supernumerary: "Supernumerary",
  OnCall: "On Call",
  OffRestDay: "Off / Rest Day",
};

export const SHIFT_BANDS_LIST: readonly ShiftBand[] = [
  "Early",
  "Late",
  "LongDay",
  "Twilight",
  "Night",
  "SleepIn",
];

export function buildUkHorizonDays(
  weekStartKey: string,
  weeks: 1 | 2 | 4,
): WorkspaceDayColumn[] {
  const totalDays = weeks * 7;
  return Array.from({ length: totalDays }, (_, idx) => {
    const dateStr = addUkCalendarDaysToKey(weekStartKey, idx);
    const [, mmStr, ddStr] = dateStr.split("-");
    const monthIdx = Math.max(0, Math.min(11, Number(mmStr) - 1));
    const dow = getUkDayOfWeek(dateStr);
    return {
      key: dateStr,
      dateStr,
      dayName: SHORT_DAYS[dow] ?? "Mon",
      dayNumber: `${ddStr} ${SHORT_MONTHS[monthIdx] ?? ""}`,
      dayOfWeek: dow,
    };
  });
}

export function formatUkDateRangeLabel(
  fromDateKey: string,
  toDateKey: string,
): string {
  const formatOne = (key: string) => {
    const [yyyy, mm, dd] = key.split("-");
    const m = SHORT_MONTHS[Math.max(0, Math.min(11, Number(mm) - 1))] ?? "";
    return `${dd} ${m} ${yyyy}`;
  };
  return `${formatOne(fromDateKey)} – ${formatOne(toDateKey)}`;
}

export function getTodayUkWeekStartKey(): string {
  return getUkWeekStartDateKey(new Date());
}

export function getShiftUkDateKey(shift: Shift): string {
  try {
    return toUkDateKey(shift.startTime);
  } catch {
    return "";
  }
}

export function formatShiftUkTimeRange(
  startTime: string | Date,
  endTime: string | Date,
): string {
  try {
    const s = getUkWallClockParts(startTime);
    const e = getUkWallClockParts(endTime);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(s.hour)}:${pad(s.minute)}–${pad(e.hour)}:${pad(e.minute)}`;
  } catch {
    return "";
  }
}

export function getStaffOperationalRoleLabel(staff: StaffMember): string {
  if (staff.defaultOperationalRole?.trim()) {
    return staff.defaultOperationalRole.replace(/([a-z])([A-Z])/g, "$1 $2");
  }
  return staff.role?.name || "Staff";
}

export function computeStaffWeeklyWakingHours(
  staffId: string,
  shifts: Shift[],
  horizonWeeks: number,
): number {
  let total = 0;
  for (const shift of shifts) {
    if (shift.status === "Cancelled" || shift.shiftCategory === "OffRestDay") {
      continue;
    }
    const assigned =
      shift.slots?.some(
        (sl) => sl.assignedUserId === staffId && sl.slotStatus === "Assigned",
      ) ||
      shift.assignments?.some((a) => a.userId === staffId) ||
      shift.userIds?.includes(staffId);
    if (!assigned) continue;

    const start = new Date(shift.startTime);
    const end = new Date(shift.endTime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      continue;
    }
    const breakdown = calculateShiftDurationBreakdown({
      startTime: start,
      endTime: end,
      breakDurationMinutes: shift.breakDurationMinutes ?? 0,
      isBreakPaid: shift.isBreakPaid ?? false,
      isSleepIn: shift.isSleepIn || shift.shiftCategory === "SleepIn",
    });
    total += breakdown.wakingHours;
  }
  const perWeek = horizonWeeks > 0 ? total / horizonWeeks : total;
  return Math.round(perWeek * 10) / 10;
}

export function resolveAvailabilityForDay(
  staffId: string,
  dateStr: string,
  dayOfWeek: number,
  availabilities: StaffAvailabilityItem[],
): "Preferred" | "Available" | "Unavailable" | null {
  const userEntries = availabilities.filter((a) => a.userId === staffId);
  const override = userEntries.find(
    (a) =>
      a.kind === "DateOverride" &&
      a.specificDate &&
      String(a.specificDate).slice(0, 10) === dateStr,
  );
  if (override) return override.preference;

  const recurring = userEntries.find(
    (a) => a.kind === "RecurringWeekly" && a.dayOfWeek === dayOfWeek,
  );
  return recurring ? recurring.preference : null;
}

export function getOpenOrAgencySlotsForDay(
  shifts: Shift[],
  dateStr: string,
): Array<{ shift: Shift; slot: ShiftRoleSlotItem }> {
  const items: Array<{ shift: Shift; slot: ShiftRoleSlotItem }> = [];
  for (const shift of shifts) {
    if (shift.status === "Cancelled") continue;
    if (getShiftUkDateKey(shift) !== dateStr) continue;
    for (const slot of shift.slots ?? []) {
      if (
        slot.slotStatus === "Open" ||
        slot.slotStatus === "Offered" ||
        slot.slotStatus === "AgencyBooked"
      ) {
        items.push({ shift, slot });
      }
    }
  }
  return items;
}

export function getFallbackTerminology(
  careSetting: CareSetting,
): SettingTerminology {
  return getSettingTerminology(careSetting);
}

export function extractRotaApiError(err: unknown): {
  message: string;
  code?: string;
  gaps?: unknown[];
} {
  if (err && typeof err === "object") {
    const withData = err as {
      message?: string;
      responseData?: { code?: string; message?: string | string[]; gaps?: unknown[] };
    };
    const rawMsg = withData.responseData?.message;
    const message = Array.isArray(rawMsg)
      ? rawMsg.join("; ")
      : rawMsg || withData.message || "Request failed";
    return {
      message,
      code: withData.responseData?.code,
      gaps: withData.responseData?.gaps,
    };
  }
  return { message: "An unexpected error occurred" };
}
