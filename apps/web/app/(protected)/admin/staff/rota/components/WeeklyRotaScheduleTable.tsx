"use client";

import React from "react";
import { toUkDateKey } from "@repo/rota-engine";
import {
  Card,
  EmptyState,
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from "@repo/ui/components/ui";
import { cn } from "@repo/ui/lib/utils";
import type { PropertyItem, SchemeItem } from "../../../../../../lib/types/facility";
import type {
  ShiftRoleSlotItem,
  StaffAvailabilityItem,
} from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";
import { StaffGridOpenSlotsRow } from "./StaffGridOpenSlotsRow";
import { StaffGridRow } from "./StaffGridRow";

export interface DayColumnInfo {
  key: string;
  dayName: string;
  dayNumber: string;
  dateStr: string;
  dayOfWeek?: number;
}

interface WeeklyRotaScheduleTableProps {
  days: DayColumnInfo[];
  horizonWeeks?: number;
  staffList: StaffMember[];
  shifts: Shift[];
  availabilities?: StaffAvailabilityItem[];
  schemes?: SchemeItem[];
  properties?: PropertyItem[];
  isLocked?: boolean;
  onSelectShift: (shift: Shift, staffName: string, dayLabel: string) => void;
  onAddShiftBlock: (staff: StaffMember, day: DayColumnInfo) => void;
  onSelectOpenSlot?: (shift: Shift, slot: ShiftRoleSlotItem) => void;
}

export function WeeklyRotaScheduleTable({
  days,
  horizonWeeks = 1,
  staffList,
  shifts,
  availabilities = [],
  schemes = [],
  properties = [],
  isLocked = false,
  onSelectShift,
  onAddShiftBlock,
  onSelectOpenSlot,
}: WeeklyRotaScheduleTableProps): React.JSX.Element {
  const todayDateStr = toUkDateKey(new Date());

  return (
    <Card
      variant="white"
      className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs font-sans gap-0"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 mb-3">
        <div>
          <Text as="h2" size="base" weight="semibold" className="text-slate-900">
            Staff Grid &amp; Open / Agency Coverage
          </Text>
          <Text size="sm" variant="muted">
            Contracted hours, WTR/visa meters, availability preferences, and
            unfilled open/agency slots.
          </Text>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-amber-500" /> Open / Offered
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-indigo-500" /> Agency
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-500" /> Assigned
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-rose-500" /> Night / Alert
          </span>
        </div>
      </div>

      {staffList.length === 0 ? (
        <EmptyState
          title="No staff members match the active filters"
          description="Adjust filters or add staff in the Staff Directory to schedule shifts."
        />
      ) : (
        <div className="w-full overflow-x-auto">
          <Table className="min-w-[920px] border-collapse">
            <TableHeader>
              <TableRow className="border-b border-slate-200 hover:bg-transparent">
                <TableHead className="w-64 py-2.5 px-3 font-semibold text-slate-700 sticky left-0 bg-white z-10">
                  Staff Member &amp; Hours
                </TableHead>
                {days.map((d) => (
                  <TableHead
                    key={d.key}
                    className={cn(
                      "py-2.5 px-2 text-center min-w-28",
                      d.dateStr === todayDateStr && "bg-emerald-50/50",
                    )}
                  >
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
              <StaffGridOpenSlotsRow
                days={days}
                shifts={shifts}
                onSelectOpenSlot={onSelectOpenSlot}
              />

              {staffList.map((staff) => (
                <StaffGridRow
                  key={staff.id}
                  staff={staff}
                  days={days}
                  horizonWeeks={horizonWeeks}
                  shifts={shifts}
                  availabilities={availabilities}
                  schemes={schemes}
                  properties={properties}
                  todayDateStr={todayDateStr}
                  isLocked={isLocked}
                  onSelectShift={onSelectShift}
                  onAddShiftBlock={onAddShiftBlock}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}
