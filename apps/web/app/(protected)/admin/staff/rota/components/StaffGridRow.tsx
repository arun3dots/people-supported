"use client";

import React from "react";
import { Bed, Moon } from "lucide-react";
import { Badge, TableCell, TableRow, Text } from "@repo/ui/components/ui";
import { cn } from "@repo/ui/lib/utils";
import type { PropertyItem, SchemeItem } from "../../../../../../lib/types/facility";
import type { StaffAvailabilityItem } from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";
import type { DayColumnInfo } from "./WeeklyRotaScheduleTable";
import {
  getCareBlockAppearance,
  getShiftAssignedResidentIds,
  resolveStaffLocation,
} from "./rotaDataUtils";
import {
  computeStaffWeeklyWakingHours,
  formatShiftUkTimeRange,
  getShiftUkDateKey,
  getStaffOperationalRoleLabel,
  resolveAvailabilityForDay,
} from "./rotaWorkspaceUtils";

interface StaffGridRowProps {
  staff: StaffMember;
  days: DayColumnInfo[];
  horizonWeeks: number;
  shifts: Shift[];
  availabilities: StaffAvailabilityItem[];
  schemes: SchemeItem[];
  properties: PropertyItem[];
  todayDateStr: string;
  isLocked: boolean;
  onSelectShift: (shift: Shift, staffName: string, dayLabel: string) => void;
  onAddShiftBlock: (staff: StaffMember, day: DayColumnInfo) => void;
}

const AVAILABILITY_BADGE: Record<
  "Preferred" | "Available" | "Unavailable",
  { label: string; className: string }
> = {
  Preferred: {
    label: "Pref",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  Available: {
    label: "Avail",
    className: "bg-sky-50 text-sky-700 border-sky-200",
  },
  Unavailable: {
    label: "Unavail",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

export function StaffGridRow({
  staff,
  days,
  horizonWeeks,
  shifts,
  availabilities,
  schemes,
  properties,
  todayDateStr,
  isLocked,
  onSelectShift,
  onAddShiftBlock,
}: StaffGridRowProps): React.JSX.Element {
  const roleLabel = getStaffOperationalRoleLabel(staff);
  const { propertyName } = resolveStaffLocation(staff, schemes, properties);
  const weeklyHours = computeStaffWeeklyWakingHours(
    staff.id,
    shifts,
    horizonWeeks,
  );
  const contracted = staff.contractedHoursPerWeek ?? null;
  const visaCap = staff.rightToWork?.maxHoursPerWeek ?? null;
  const effectiveCap = visaCap ?? (staff.wtrOptOut ? null : 48);
  const exceedsCap = effectiveCap !== null && weeklyHours > effectiveCap;
  const exceedsContracted =
    contracted !== null && contracted > 0 && weeklyHours > contracted;

  const getShiftsForDay = (dayDateStr: string): Shift[] =>
    shifts
      .filter((s) => {
        if (s.status === "Cancelled") return false;
        const hasStaff =
          s.slots?.some(
            (sl) =>
              sl.assignedUserId === staff.id && sl.slotStatus === "Assigned",
          ) ||
          s.userIds?.includes(staff.id) ||
          s.assignments?.some((a) => a.userId === staff.id);
        return hasStaff && getShiftUkDateKey(s) === dayDateStr;
      })
      .sort(
        (a, b) =>
          new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
      );

  return (
    <TableRow className="border-b border-slate-100 hover:bg-slate-50/40">
      <TableCell className="py-2.5 px-3 sticky left-0 bg-white z-10 align-top">
        <div className="space-y-1">
          <div className="flex items-center gap-2 min-w-0">
            <div className="size-8 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center justify-center font-semibold text-xs shrink-0">
              {staff.fullName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <Text size="sm" weight="semibold" className="text-slate-900 truncate">
                {staff.fullName}
              </Text>
              <Text size="xs" variant="muted" className="truncate">
                {propertyName ? `${roleLabel} · ${propertyName}` : roleLabel}
              </Text>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <Badge
              variant="outline"
              className={cn(
                "text-xs px-1.5 py-0 shadow-none",
                exceedsCap
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : exceedsContracted
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-slate-50 text-slate-700 border-slate-200",
              )}
            >
              {weeklyHours}h
              {contracted !== null ? ` / ${contracted}h` : "/wk"}
            </Badge>
            {visaCap !== null && (
              <Badge
                variant="outline"
                className={cn(
                  "text-xs px-1.5 py-0 shadow-none",
                  weeklyHours > visaCap
                    ? "bg-rose-100 text-rose-800 border-rose-300"
                    : "bg-sky-50 text-sky-700 border-sky-200",
                )}
              >
                Visa {visaCap}h
              </Badge>
            )}
            {staff.nmcPin && (
              <Badge
                variant="outline"
                className="text-xs px-1.5 py-0 bg-indigo-50 text-indigo-700 border-indigo-200 shadow-none"
              >
                RN
              </Badge>
            )}
            {staff.isBankStaff && (
              <Badge
                variant="outline"
                className="text-xs px-1.5 py-0 bg-emerald-50 text-emerald-700 border-emerald-200 shadow-none"
              >
                Bank
              </Badge>
            )}
          </div>
        </div>
      </TableCell>

      {days.map((d) => {
        const dayShifts = getShiftsForDay(d.dateStr);
        const isPastDate = d.dateStr < todayDateStr;
        const isAddDisabled = isPastDate || isLocked;
        const dow =
          d.dayOfWeek ?? new Date(`${d.dateStr}T12:00:00Z`).getUTCDay();
        const availability = resolveAvailabilityForDay(
          staff.id,
          d.dateStr,
          dow,
          availabilities,
        );
        const availMeta = availability ? AVAILABILITY_BADGE[availability] : null;

        return (
          <TableCell
            key={d.key}
            className={cn(
              "py-2 px-1.5 text-center align-top",
              d.dateStr === todayDateStr && "bg-emerald-50/20",
            )}
          >
            <div className="flex flex-col gap-1">
              {availMeta && (
                <span
                  className={cn(
                    "inline-block self-end rounded px-1.5 py-0.5 text-xs font-medium border",
                    availMeta.className,
                  )}
                >
                  {availMeta.label}
                </span>
              )}

              {dayShifts.length === 0 ? (
                <button
                  type="button"
                  disabled={isAddDisabled}
                  onClick={() => !isAddDisabled && onAddShiftBlock(staff, d)}
                  className={cn(
                    "w-full h-11 rounded-xl border border-dashed flex items-center justify-center text-xs transition-colors",
                    isAddDisabled
                      ? "border-slate-100 bg-slate-50/40 text-slate-300 cursor-not-allowed"
                      : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/40 text-slate-400 hover:text-emerald-700 cursor-pointer",
                  )}
                >
                  {isAddDisabled ? "—" : "+"}
                </button>
              ) : (
                dayShifts.map((shift) => {
                  const appearance = getCareBlockAppearance(
                    shift.shiftCategory || shift.careType,
                    getShiftAssignedResidentIds(shift).length,
                  );
                  const mySlot = shift.slots?.find(
                    (sl) => sl.assignedUserId === staff.id,
                  );
                  return (
                    <button
                      key={shift.id}
                      type="button"
                      onClick={() =>
                        onSelectShift(
                          shift,
                          staff.fullName,
                          `${d.dayName} ${d.dayNumber}`,
                        )
                      }
                      className={cn(
                        "w-full rounded-xl px-2 py-1.5 text-left transition-colors cursor-pointer space-y-0.5",
                        appearance.cellClassName,
                      )}
                    >
                      <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                        <span className="inline-flex items-center gap-1 truncate">
                          {appearance.isSleepIn && (
                            <Bed className="size-3 shrink-0" />
                          )}
                          {appearance.isNight && (
                            <Moon className="size-3 shrink-0" />
                          )}
                          {formatShiftUkTimeRange(shift.startTime, shift.endTime)}
                        </span>
                        {shift.status === "Draft" && (
                          <span className="rounded bg-amber-200/80 px-1 text-xs text-amber-900">
                            D
                          </span>
                        )}
                      </div>
                      <div className="text-xs opacity-80 truncate">
                        {mySlot?.isNurseInCharge
                          ? "NIC · "
                          : mySlot?.isShiftLeader
                            ? "SL · "
                            : ""}
                        {mySlot?.operationalRole || appearance.shortLabel}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </TableCell>
        );
      })}
    </TableRow>
  );
}
