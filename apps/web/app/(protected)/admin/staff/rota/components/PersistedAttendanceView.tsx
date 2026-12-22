"use client";

import React, { useMemo, useState } from "react";
import {
  Clock,
  FileText,
  MapPin,
  Moon,
  Pencil,
  Search,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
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
import { formatUkTimeHHmm, toUkDateKey } from "@repo/rota-engine";
import { cn } from "@repo/ui/lib/utils";
import { useGetAttendanceLogsQuery } from "../../../../../../lib/queries/shifts";
import type { AttendanceLogItem } from "../../../../../../lib/types/rota";
import { PersistedAdjustAttendanceModal } from "./PersistedAdjustAttendanceModal";
import { ShiftHandoversDrawer } from "./ShiftHandoversDrawer";
import { formatShiftUkTimeRange } from "./rotaWorkspaceUtils";

interface PersistedAttendanceViewProps {
  branchId?: string;
  fromIso: string;
  toIso: string;
  canWrite: boolean;
}

const STATUS_BADGE: Record<string, string> = {
  Approved: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Locked: "bg-slate-800 text-white border-slate-800",
  Disputed: "bg-rose-50 text-rose-800 border-rose-200",
  Pending: "bg-amber-50 text-amber-800 border-amber-200",
};

const GEOFENCE_BADGE: Record<string, string> = {
  Inside: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Outside: "bg-rose-50 text-rose-700 border-rose-200",
  Bypassed: "bg-amber-50 text-amber-800 border-amber-200",
  NotRequired: "bg-slate-50 text-slate-600 border-slate-200",
};

export function PersistedAttendanceView({
  branchId,
  fromIso,
  toIso,
  canWrite,
}: PersistedAttendanceViewProps): React.JSX.Element {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [adjustingLog, setAdjustingLog] = useState<AttendanceLogItem | null>(
    null,
  );
  const [handoverTarget, setHandoverTarget] = useState<{
    shiftId: string;
    label: string;
    logId?: string;
    wingId?: string | null;
  } | null>(null);

  const { data: logs = [], isLoading } = useGetAttendanceLogsQuery({
    branchId,
    from: fromIso,
    to: toIso,
    attendanceStatus: statusFilter !== "all" ? statusFilter : undefined,
  });

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.user.fullName.toLowerCase().includes(q) ||
        (l.shift.wing?.name ?? "").toLowerCase().includes(q) ||
        (l.slot?.operationalRole ?? "").toLowerCase().includes(q),
    );
  }, [logs, search]);

  const totals = useMemo(() => {
    let waking = 0;
    let sleepIns = 0;
    let disturbedMins = 0;
    let approved = 0;
    for (const log of filteredLogs) {
      waking += log.durationBreakdown?.wakingHours ?? 0;
      sleepIns += log.durationBreakdown?.sleepInNights ?? 0;
      disturbedMins += log.disturbedSleepMinutes ?? 0;
      if (log.attendanceStatus === "Approved" || log.attendanceStatus === "Locked") {
        approved += 1;
      }
    }
    return {
      waking: Math.round(waking * 10) / 10,
      sleepIns,
      disturbedHours: Math.round((disturbedMins / 60) * 10) / 10,
      approved,
    };
  }, [filteredLogs]);

  return (
    <div className="space-y-4 font-sans">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
          <Text size="xs" variant="muted" weight="semibold">
            Attendance Logs
          </Text>
          <Text size="2xl" weight="bold" className="text-slate-900">
            {filteredLogs.length}
          </Text>
        </Card>
        <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
          <Text size="xs" variant="muted" weight="semibold">
            Approved / Locked
          </Text>
          <Text size="2xl" weight="bold" className="text-emerald-700">
            {totals.approved} / {filteredLogs.length}
          </Text>
        </Card>
        <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
          <Text size="xs" variant="muted" weight="semibold">
            Delivered Waking Hours
          </Text>
          <Text size="2xl" weight="bold" className="text-slate-900">
            {totals.waking}h
          </Text>
        </Card>
        <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
          <Text size="xs" variant="muted" weight="semibold">
            Sleep-Ins / Disturbed
          </Text>
          <Text size="2xl" weight="bold" className="text-amber-700">
            {totals.sleepIns} nights · {totals.disturbedHours}h
          </Text>
        </Card>
      </div>

      {/* Filters & Persisted Attendance Table */}
      <Card variant="white" className="p-4 sm:p-5 rounded-2xl border-slate-200/80 shadow-xs space-y-4 gap-0">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md [&_[data-slot=input-error]]:hidden">
            <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff, wing or role..."
              className="pl-9 rounded-xl"
            />
          </div>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-48 rounded-xl bg-white">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent className="bg-white">
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="Pending">Pending</SelectItem>
              <SelectItem value="Approved">Approved</SelectItem>
              <SelectItem value="Disputed">Disputed</SelectItem>
              <SelectItem value="Locked">Locked</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="h-40 rounded-xl bg-slate-100 animate-pulse" />
        ) : filteredLogs.length === 0 ? (
          <EmptyState
            title="No attendance logs in this period"
            description="Clock-in records will appear here once staff start scheduled shifts."
          />
        ) : (
          <div className="w-full overflow-x-auto">
            <Table className="min-w-[960px]">
              <TableHeader>
                <TableRow className="border-b border-slate-200 hover:bg-transparent">
                  <TableHead>Staff &amp; Role</TableHead>
                  <TableHead>Scheduled</TableHead>
                  <TableHead>Effective Clock</TableHead>
                  <TableHead>Hours / Disturbed</TableHead>
                  <TableHead>Geofence</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {filteredLogs.map((log) => {
                  const geofence = log.clockInGeofenceStatus || "NotRequired";
                  const handoversCount = log.shiftHandovers?.length ?? 0;
                  return (
                    <TableRow key={log.id} className="border-b border-slate-100">
                      <TableCell>
                        <Text size="sm" weight="semibold" className="text-slate-900">
                          {log.user.fullName}
                        </Text>
                        <Text size="xs" variant="muted">
                          {log.slot?.operationalRole || log.user.role?.name || "Staff"}
                          {log.shift.wing?.name ? ` · ${log.shift.wing.name}` : ""}
                        </Text>
                      </TableCell>

                      <TableCell className="text-xs text-slate-700">
                        <div>{toUkDateKey(log.shift.startTime)}</div>
                        <div className="text-slate-500">
                          {formatShiftUkTimeRange(
                            log.shift.startTime,
                            log.shift.endTime,
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-xs text-slate-800">
                        <div className="inline-flex items-center gap-1 font-medium">
                          <Clock className="size-3.5 text-slate-400" />
                          {log.effectiveEndTime
                            ? formatShiftUkTimeRange(
                                log.effectiveStartTime,
                                log.effectiveEndTime,
                              )
                            : `${formatUkTimeHHmm(log.effectiveStartTime)} – Active`}
                        </div>
                        {log.adjustmentReason && (
                          <div className="text-amber-700 truncate max-w-44">
                            Adj: {log.adjustmentReason}
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="text-xs">
                        <div className="font-semibold text-slate-900">
                          {log.durationBreakdown
                            ? `${log.durationBreakdown.wakingHours}h waking`
                            : "In progress"}
                        </div>
                        {log.disturbedSleepMinutes > 0 && (
                          <div className="inline-flex items-center gap-1 text-amber-700">
                            <Moon className="size-3" />
                            {log.disturbedSleepMinutes}m disturbed sleep-in
                          </div>
                        )}
                      </TableCell>

                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-xs gap-1 shadow-none",
                            GEOFENCE_BADGE[geofence] ??
                              GEOFENCE_BADGE.NotRequired,
                          )}
                        >
                          <MapPin className="size-3" />
                          {geofence}
                        </Badge>
                      </TableCell>

                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-xs shadow-none",
                            STATUS_BADGE[log.attendanceStatus] ??
                              STATUS_BADGE.Pending,
                          )}
                        >
                          {log.attendanceStatus}
                        </Badge>
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setHandoverTarget({
                                shiftId: log.shiftId,
                                label: `${log.user.fullName} · ${toUkDateKey(log.shift.startTime)}`,
                                logId: log.id,
                                wingId: log.shift.wing?.id ?? null,
                              })
                            }
                            className="h-8 rounded-lg gap-1 text-xs"
                          >
                            <FileText className="size-3.5" />
                            Handovers ({handoversCount})
                          </Button>

                          {canWrite && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setAdjustingLog(log)}
                              className="h-8 rounded-lg gap-1 text-xs"
                            >
                              <Pencil className="size-3.5" /> Adjust
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <PersistedAdjustAttendanceModal
        open={Boolean(adjustingLog)}
        onOpenChange={(open) => !open && setAdjustingLog(null)}
        log={adjustingLog}
      />

      <ShiftHandoversDrawer
        open={Boolean(handoverTarget)}
        onOpenChange={(open) => !open && setHandoverTarget(null)}
        shiftId={handoverTarget?.shiftId}
        shiftLabel={handoverTarget?.label ?? ""}
        staffShiftLogId={handoverTarget?.logId}
        wingId={handoverTarget?.wingId}
      />
    </div>
  );
}
