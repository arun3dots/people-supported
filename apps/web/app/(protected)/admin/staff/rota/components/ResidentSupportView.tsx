"use client";

import React from "react";
import { Heart, Plus, ShieldBan, Users } from "lucide-react";
import type { SettingTerminology, ShiftCategory } from "@repo/rota-engine";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from "@repo/ui/components/ui";
import { cn } from "@repo/ui/lib/utils";
import type { Resident } from "../../../../../../lib/types/resident";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";
import { getShiftPlannedHours } from "./rotaDataUtils";
import {
  formatShiftUkTimeRange,
  getShiftUkDateKey,
  type WorkspaceDayColumn,
} from "./rotaWorkspaceUtils";

interface ResidentSupportViewProps {
  terminology: SettingTerminology;
  residents: Resident[];
  staffList: StaffMember[];
  shifts: Shift[];
  days: WorkspaceDayColumn[];
  horizonWeeks: number;
  isLocked: boolean;
  onSelectShift: (shift: Shift, staffName: string, dayLabel: string) => void;
  onAddResidentShift: (
    residentId: string,
    dateStr: string,
    category: ShiftCategory,
  ) => void;
}

function shiftTargetsResident(shift: Shift, residentId: string): boolean {
  if (shift.targetResidentIds?.includes(residentId)) return true;
  if (shift.slots?.some((sl) => sl.assignedResidentIds?.includes(residentId))) {
    return true;
  }
  return (
    shift.assignments?.some((a) => a.assignedResidentIds?.includes(residentId)) ??
    false
  );
}

export function ResidentSupportView({
  terminology,
  residents,
  staffList,
  shifts,
  days,
  horizonWeeks,
  isLocked,
  onSelectShift,
  onAddResidentShift,
}: ResidentSupportViewProps): React.JSX.Element {
  const staffMap = new Map(staffList.map((s) => [s.id, s.fullName]));

  return (
    <Card
      variant="white"
      className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4 font-sans gap-0"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <Text as="h2" size="base" weight="semibold" className="text-slate-900">
            {terminology.residentSingular} 1:1 &amp; 2:1 Support Schedule
          </Text>
          <Text size="sm" variant="muted">
            Dedicated person-centered rota showing preferred carers,
            do-not-assign protections, and remaining weekly commissioned hours.
          </Text>
        </div>
      </div>

      {residents.length === 0 ? (
        <EmptyState
          title={`No active ${terminology.residentPlural.toLowerCase()} found`}
          description="Admit or activate people supported to plan dedicated 1:1 and 2:1 shifts."
        />
      ) : (
        <div className="w-full overflow-x-auto">
          <Table className="min-w-[920px]">
            <TableHeader>
              <TableRow className="border-b border-slate-200 hover:bg-transparent">
                <TableHead className="w-64 font-semibold text-slate-700 sticky left-0 bg-white z-10">
                  {terminology.residentSingular} &amp; Commissioned Hours
                </TableHead>
                {days.map((d) => (
                  <TableHead key={d.key} className="text-center min-w-28">
                    <Text size="sm" weight="semibold" className="text-slate-800">
                      {d.dayName}
                    </Text>
                    <Text size="xs" variant="muted">
                      {d.dayNumber}
                    </Text>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>

            <TableBody>
              {residents.map((resident) => {
                const resShifts = shifts.filter(
                  (s) =>
                    s.status !== "Cancelled" &&
                    shiftTargetsResident(s, resident.id),
                );
                const scheduledTotal =
                  Math.round(
                    resShifts.reduce(
                      (sum, s) => sum + getShiftPlannedHours(s),
                      0,
                    ) * 10,
                  ) / 10;
                const weeklyCommissioned =
                  (resident.supportedLivingDetails?.supportHoursPerWeek ?? 0) *
                  horizonWeeks;
                const remaining =
                  Math.round((weeklyCommissioned - scheduledTotal) * 10) / 10;

                const preferredNames = (resident.preferredCarerIds ?? [])
                  .map((id) => staffMap.get(id))
                  .filter((n): n is string => Boolean(n));
                const doNotAssignCount = resident.doNotAssignIds?.length ?? 0;

                return (
                  <TableRow
                    key={resident.id}
                    className="border-b border-slate-100 hover:bg-slate-50/40"
                  >
                    <TableCell className="py-3 px-3 sticky left-0 bg-white z-10 align-top">
                      <div className="space-y-1.5">
                        <Text
                          size="sm"
                          weight="semibold"
                          className="text-slate-900"
                        >
                          {resident.fullName}
                        </Text>

                        <div className="flex flex-wrap gap-1">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-xs shadow-none",
                              weeklyCommissioned > 0 && remaining > 0
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-emerald-50 text-emerald-800 border-emerald-200",
                            )}
                          >
                            {scheduledTotal}h
                            {weeklyCommissioned > 0
                              ? ` / ${weeklyCommissioned}h (${remaining >= 0 ? `${remaining}h left` : `+${Math.abs(remaining)}h`})`
                              : " scheduled"}
                          </Badge>

                          {doNotAssignCount > 0 && (
                            <Badge
                              variant="outline"
                              className="text-xs bg-rose-50 text-rose-700 border-rose-200 gap-1 shadow-none"
                            >
                              <ShieldBan className="size-3" />
                              {doNotAssignCount} excluded
                            </Badge>
                          )}
                        </div>

                        {preferredNames.length > 0 && (
                          <div className="flex items-center gap-1 text-xs text-emerald-700">
                            <Heart className="size-3 shrink-0" />
                            <span className="truncate">
                              {preferredNames.slice(0, 2).join(", ")}
                            </span>
                          </div>
                        )}
                      </div>
                    </TableCell>

                    {days.map((d) => {
                      const dayResShifts = resShifts.filter(
                        (s) => getShiftUkDateKey(s) === d.dateStr,
                      );

                      return (
                        <TableCell key={d.key} className="py-2 px-1.5 align-top">
                          <div className="space-y-1">
                            {dayResShifts.map((shift) => {
                              const isTwoToOne =
                                shift.shiftCategory === "TwoToOne" ||
                                shift.careType?.includes("2:1");
                              const assignedNames = (shift.slots ?? [])
                                .map(
                                  (sl) =>
                                    sl.assignedUser?.fullName ||
                                    sl.agencyBookings?.[0]?.workerName,
                                )
                                .filter((n): n is string => Boolean(n));
                              const openCount = (shift.slots ?? []).filter(
                                (sl) =>
                                  sl.slotStatus === "Open" ||
                                  sl.slotStatus === "Offered",
                              ).length;

                              return (
                                <button
                                  key={shift.id}
                                  type="button"
                                  onClick={() =>
                                    onSelectShift(
                                      shift,
                                      assignedNames[0] || resident.fullName,
                                      `${d.dayName} ${d.dayNumber}`,
                                    )
                                  }
                                  className={cn(
                                    "w-full rounded-xl border px-2 py-1.5 text-left text-xs transition-colors cursor-pointer space-y-0.5",
                                    isTwoToOne
                                      ? "bg-indigo-50 border-indigo-200 text-indigo-900 hover:bg-indigo-100"
                                      : "bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100",
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-1 font-semibold">
                                    <span>
                                      {isTwoToOne ? "2:1" : "1:1"} ·{" "}
                                      {formatShiftUkTimeRange(
                                        shift.startTime,
                                        shift.endTime,
                                      )}
                                    </span>
                                    {openCount > 0 && (
                                      <span className="rounded bg-amber-200 px-1 text-amber-950">
                                        {openCount} open
                                      </span>
                                    )}
                                  </div>
                                  <div className="truncate opacity-80 flex items-center gap-1">
                                    <Users className="size-3 shrink-0" />
                                    {assignedNames.length > 0
                                      ? assignedNames.join(", ")
                                      : "Unassigned"}
                                  </div>
                                </button>
                              );
                            })}

                            {!isLocked && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  onAddResidentShift(
                                    resident.id,
                                    d.dateStr,
                                    "OneToOne",
                                  )
                                }
                                className="w-full h-7 rounded-lg text-xs text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 gap-1"
                              >
                                <Plus className="size-3" /> 1:1
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}
