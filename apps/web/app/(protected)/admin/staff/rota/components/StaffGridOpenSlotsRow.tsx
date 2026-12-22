"use client";

import React from "react";
import { AlertCircle, Building2, UserPlus } from "lucide-react";
import { TableCell, TableRow, Text } from "@repo/ui/components/ui";
import { cn } from "@repo/ui/lib/utils";
import type { ShiftRoleSlotItem } from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { DayColumnInfo } from "./WeeklyRotaScheduleTable";
import {
  formatShiftUkTimeRange,
  getOpenOrAgencySlotsForDay,
} from "./rotaWorkspaceUtils";

interface StaffGridOpenSlotsRowProps {
  days: DayColumnInfo[];
  shifts: Shift[];
  onSelectOpenSlot?: (shift: Shift, slot: ShiftRoleSlotItem) => void;
}

export function StaffGridOpenSlotsRow({
  days,
  shifts,
  onSelectOpenSlot,
}: StaffGridOpenSlotsRowProps): React.JSX.Element {
  return (
    <TableRow className="bg-amber-50/40 border-b border-amber-200/70 hover:bg-amber-50/60">
      <TableCell className="py-2.5 px-3 sticky left-0 bg-amber-50/90 z-10">
        <div className="flex items-center gap-2">
          <div className="size-8 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <UserPlus className="size-4" />
          </div>
          <div className="min-w-0">
            <Text size="sm" weight="bold" className="text-amber-950">
              Open &amp; Agency Slots
            </Text>
            <Text size="xs" className="text-amber-800">
              Click a slot to assign, broadcast or book agency
            </Text>
          </div>
        </div>
      </TableCell>
      {days.map((d) => {
        const openItems = getOpenOrAgencySlotsForDay(shifts, d.dateStr);
        return (
          <TableCell key={d.key} className="py-2 px-1.5 align-top">
            {openItems.length === 0 ? (
              <div className="h-11 rounded-lg border border-dashed border-amber-200/70 flex items-center justify-center text-xs text-slate-400">
                —
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {openItems.map(({ shift, slot }) => {
                  const isAgency = slot.slotStatus === "AgencyBooked";
                  const agencyWorker = slot.agencyBookings?.[0];
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => onSelectOpenSlot?.(shift, slot)}
                      className={cn(
                        "w-full rounded-lg border px-2 py-1 text-left text-xs transition-colors cursor-pointer",
                        isAgency
                          ? "bg-indigo-50 border-indigo-200 text-indigo-900 hover:bg-indigo-100"
                          : slot.slotStatus === "Offered"
                            ? "bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100"
                            : "bg-amber-100/80 border-amber-300 text-amber-950 hover:bg-amber-200/70",
                      )}
                    >
                      <div className="font-semibold truncate flex items-center gap-1">
                        {isAgency ? (
                          <Building2 className="size-3 shrink-0" />
                        ) : (
                          <AlertCircle className="size-3 shrink-0" />
                        )}
                        <span>
                          {isAgency
                            ? agencyWorker?.workerName || "Agency"
                            : slot.slotStatus}
                        </span>
                      </div>
                      <div className="truncate opacity-80">
                        {slot.operationalRole} ·{" "}
                        {formatShiftUkTimeRange(shift.startTime, shift.endTime)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </TableCell>
        );
      })}
    </TableRow>
  );
}
