"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Building2, CheckCircle2, Plus } from "lucide-react";
import {
  getUkWallClockParts,
  type SafeStaffingEvaluationResult,
  type SettingTerminology,
  type ShiftBand,
} from "@repo/rota-engine";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from "@repo/ui/components/ui";
import { cn } from "@repo/ui/lib/utils";
import type {
  BranchWingSettingItem,
  ShiftRoleSlotItem,
} from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import {
  SHIFT_BANDS_LIST,
  getShiftUkDateKey,
  type WorkspaceDayColumn,
} from "./rotaWorkspaceUtils";

interface WingCoverageViewProps {
  terminology: SettingTerminology;
  wings: BranchWingSettingItem[];
  days: WorkspaceDayColumn[];
  shifts: Shift[];
  gapEvaluation?: SafeStaffingEvaluationResult;
  isLocked: boolean;
  onSelectSlot: (shift: Shift, slot: ShiftRoleSlotItem) => void;
  onAddShiftForWing: (wingId: string, dateStr: string, band: ShiftBand) => void;
}

const WING_SETTING_BADGE: Record<string, string> = {
  NursingCare: "bg-indigo-50 text-indigo-800 border-indigo-200",
  ResidentialCare: "bg-sky-50 text-sky-800 border-sky-200",
  SupportedLiving: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

function inferShiftBand(shift: Shift): ShiftBand {
  if (shift.shiftBand) return shift.shiftBand;
  if (shift.isSleepIn || shift.shiftCategory === "SleepIn") return "SleepIn";
  if (shift.shiftCategory === "WakingNight") return "Night";
  const hour = getUkWallClockParts(shift.startTime).hour;
  if (hour >= 19 || hour < 5) return "Night";
  if (hour >= 13) return "Late";
  return "Early";
}

export function WingCoverageView({
  terminology,
  wings,
  days,
  shifts,
  gapEvaluation,
  isLocked,
  onSelectSlot,
  onAddShiftForWing,
}: WingCoverageViewProps): React.JSX.Element {
  const [selectedDay, setSelectedDay] = useState<string>(
    days[0]?.dateStr ?? "",
  );

  const activeDateStr = useMemo(() => {
    if (days.some((d) => d.dateStr === selectedDay)) return selectedDay;
    return days[0]?.dateStr ?? "";
  }, [days, selectedDay]);

  const dayShifts = useMemo(
    () =>
      shifts.filter(
        (s) => s.status !== "Cancelled" && getShiftUkDateKey(s) === activeDateStr,
      ),
    [shifts, activeDateStr],
  );

  return (
    <Card
      variant="white"
      className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4 font-sans gap-0"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <Text as="h2" size="base" weight="semibold" className="text-slate-900">
            {terminology.coverageTabLabel} Matrix
          </Text>
          <Text size="sm" variant="muted">
            {terminology.locationPlural} × shift bands with exact filled vs
            required role slots. Click any open slot to assign, broadcast or
            book agency.
          </Text>
        </div>

        <div className="w-full sm:w-56">
          <Select value={activeDateStr} onValueChange={setSelectedDay}>
            <SelectTrigger className="rounded-xl bg-white border-slate-200">
              <SelectValue placeholder="Select day" />
            </SelectTrigger>
            <SelectContent className="bg-white">
              {days.map((d) => (
                <SelectItem key={d.dateStr} value={d.dateStr}>
                  {d.dayName} {d.dayNumber}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {wings.length === 0 ? (
        <EmptyState
          title={`No ${terminology.locationPlural.toLowerCase()} configured`}
          description={`Create ${terminology.locationPlural.toLowerCase()} in Facility Configuration to monitor shift band coverage.`}
        />
      ) : (
        <div className="w-full overflow-x-auto">
          <Table className="min-w-[960px]">
            <TableHeader>
              <TableRow className="border-b border-slate-200 hover:bg-transparent">
                <TableHead className="w-56 font-semibold text-slate-700">
                  {terminology.locationSingular}
                </TableHead>
                {SHIFT_BANDS_LIST.map((band) => (
                  <TableHead
                    key={band}
                    className="text-center font-semibold text-slate-700 min-w-36"
                  >
                    {band}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>

            <TableBody>
              {wings.map((wing) => (
                <TableRow
                  key={wing.id}
                  className="border-b border-slate-100 hover:bg-slate-50/40"
                >
                  <TableCell className="align-top py-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900 text-sm">
                        <Building2 className="size-4 text-slate-400 shrink-0" />
                        <span>{wing.name}</span>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-xs shadow-none",
                          WING_SETTING_BADGE[wing.effectiveCareSetting] ??
                            "bg-slate-50 text-slate-700 border-slate-200",
                        )}
                      >
                        {wing.effectiveCareSetting}
                        {wing.careSettingOverride ? " (Override)" : ""}
                      </Badge>
                    </div>
                  </TableCell>

                  {SHIFT_BANDS_LIST.map((band) => {
                    const cellShifts = dayShifts.filter(
                      (s) => s.wingId === wing.id && inferShiftBand(s) === band,
                    );
                    const cellSlots = cellShifts.flatMap((sh) =>
                      (sh.slots ?? []).map((sl) => ({ shift: sh, slot: sl })),
                    );
                    const filledCount = cellSlots.filter(
                      ({ slot }) =>
                        slot.slotStatus === "Assigned" ||
                        slot.slotStatus === "AgencyBooked",
                    ).length;

                    const matchingGaps = (gapEvaluation?.gaps ?? []).filter(
                      (g) =>
                        g.ukDateKey === activeDateStr &&
                        g.wingId === wing.id &&
                        g.shiftBand === band,
                    );

                    // Group role summaries (e.g. 1/1 RN-in-Charge, 3/4 HCA)
                    const roleBuckets = new Map<
                      string,
                      { filled: number; total: number }
                    >();
                    cellSlots.forEach(({ slot }) => {
                      const label = slot.isNurseInCharge
                        ? `${slot.operationalRole} (NIC)`
                        : slot.operationalRole;
                      const prev = roleBuckets.get(label) ?? {
                        filled: 0,
                        total: 0,
                      };
                      prev.total += 1;
                      if (
                        slot.slotStatus === "Assigned" ||
                        slot.slotStatus === "AgencyBooked"
                      ) {
                        prev.filled += 1;
                      }
                      roleBuckets.set(label, prev);
                    });

                    return (
                      <TableCell key={band} className="align-top py-2.5 px-2">
                        <div className="space-y-1.5">
                          {matchingGaps.length > 0 && (
                            <div className="rounded-lg bg-rose-50 border border-rose-200 px-2 py-1 text-xs text-rose-800 flex items-center gap-1">
                              <AlertTriangle className="size-3 shrink-0" />
                              <span className="truncate">
                                {matchingGaps[0]?.message}
                              </span>
                            </div>
                          )}

                          {roleBuckets.size > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {Array.from(roleBuckets.entries()).map(
                                ([label, counts]) => {
                                  const ok = counts.filled >= counts.total;
                                  return (
                                    <span
                                      key={label}
                                      className={cn(
                                        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium border",
                                        ok
                                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                          : "bg-amber-50 text-amber-900 border-amber-200",
                                      )}
                                    >
                                      {ok && (
                                        <CheckCircle2 className="size-3 shrink-0" />
                                      )}
                                      {counts.filled}/{counts.total} {label}
                                    </span>
                                  );
                                },
                              )}
                            </div>
                          )}

                          {cellSlots.length > 0 ? (
                            <div className="space-y-1">
                              {cellSlots.map(({ shift, slot }) => {
                                const isOpen =
                                  slot.slotStatus === "Open" ||
                                  slot.slotStatus === "Offered";
                                const isAgency =
                                  slot.slotStatus === "AgencyBooked";
                                const name = isAgency
                                  ? `Agency: ${slot.agencyBookings?.[0]?.workerName || "Booked"}`
                                  : slot.assignedUser?.fullName ||
                                    `${slot.slotStatus} · ${slot.operationalRole}`;
                                return (
                                  <button
                                    key={slot.id}
                                    type="button"
                                    onClick={() => onSelectSlot(shift, slot)}
                                    className={cn(
                                      "w-full rounded-lg border px-2 py-1 text-left text-xs truncate cursor-pointer transition-colors",
                                      isOpen
                                        ? "bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100"
                                        : isAgency
                                          ? "bg-indigo-50 border-indigo-200 text-indigo-900 hover:bg-indigo-100"
                                          : "bg-white border-slate-200 text-slate-700 hover:border-emerald-300",
                                    )}
                                  >
                                    {name}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-center text-xs text-slate-400 py-1">
                              {filledCount === 0 ? "No shifts" : ""}
                            </div>
                          )}

                          {!isLocked && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                onAddShiftForWing(wing.id, activeDateStr, band)
                              }
                              className="w-full h-7 text-xs text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg gap-1"
                            >
                              <Plus className="size-3" /> Add {band}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}
