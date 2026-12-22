"use client";

import React, { useMemo } from "react";
import { Award } from "lucide-react";
import { toUkDateKey } from "@repo/rota-engine";
import { Card, Text } from "@repo/ui/components/ui";
import type { LeaveRequestItem } from "../../../../../../lib/queries/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";

interface AnnualLeaveBalancesCardProps {
  staffList: StaffMember[];
  requests: LeaveRequestItem[];
}

interface StaffLeaveBalance {
  id: string;
  name: string;
  role: string;
  allowanceDays: number;
  takenDays: number;
  bookedDays: number;
  remainingDays: number;
}

const FULL_TIME_WEEKLY_HOURS = 37.5;
const STATUTORY_FULL_TIME_DAYS = 28;

function getUkLeaveYearBounds(now: Date): {
  startYear: number;
  start: Date;
  end: Date;
} {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth(); // 0-indexed (3 = April)
  const startYear = month >= 3 ? year : year - 1;
  return {
    startYear,
    start: new Date(Date.UTC(startYear, 3, 1, 0, 0, 0)),
    end: new Date(Date.UTC(startYear + 1, 2, 31, 23, 59, 59)),
  };
}

function inclusiveUkCalendarDays(start: Date, end: Date): number {
  const [sy = 1970, sm = 1, sd = 1] = toUkDateKey(start).split("-").map(Number);
  const [ey = 1970, em = 1, ed = 1] = toUkDateKey(end).split("-").map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.max(1, Math.round((endUtc - startUtc) / 86_400_000) + 1);
}

export function AnnualLeaveBalancesCard({
  staffList,
  requests,
}: AnnualLeaveBalancesCardProps): React.JSX.Element {
  const now = useMemo(() => new Date(), []);
  const leaveYear = useMemo(() => getUkLeaveYearBounds(now), [now]);

  const balances: StaffLeaveBalance[] = useMemo(() => {
    return staffList.slice(0, 8).map((staff) => {
      const contracted = staff.contractedHoursPerWeek;
      const allowanceDays =
        typeof contracted === "number" && contracted > 0
          ? Math.round(
              Math.min(1, contracted / FULL_TIME_WEEKLY_HOURS) *
                STATUTORY_FULL_TIME_DAYS *
                2,
            ) / 2
          : STATUTORY_FULL_TIME_DAYS;

      const staffRequests = requests.filter(
        (r) =>
          (r.staffId === staff.id || r.staff?.id === staff.id) &&
          r.type === "Annual Leave" &&
          (r.status === "Approved" || r.status === "Pending"),
      );

      let takenDays = 0;
      let bookedDays = 0;

      staffRequests.forEach((r) => {
        const start = new Date(r.startDate);
        const end = new Date(r.endDate);
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
          return;
        }
        if (end < leaveYear.start || start > leaveYear.end) return;

        const clampedStart = start < leaveYear.start ? leaveYear.start : start;
        const clampedEnd = end > leaveYear.end ? leaveYear.end : end;
        const days = r.isPartialDay
          ? 0.5
          : inclusiveUkCalendarDays(clampedStart, clampedEnd);

        if (r.status === "Approved" && clampedEnd <= now) {
          takenDays += days;
        } else {
          bookedDays += days;
        }
      });

      const remainingDays = Math.max(
        0,
        Math.round((allowanceDays - takenDays - bookedDays) * 2) / 2,
      );

      return {
        id: staff.id,
        name: staff.fullName,
        role: staff.defaultOperationalRole || staff.role?.name || "Staff",
        allowanceDays,
        takenDays,
        bookedDays,
        remainingDays,
      };
    });
  }, [staffList, requests, leaveYear, now]);

  return (
    <Card
      variant="surface"
      border="default"
      className="p-5 font-sans gap-3 border-none shadow-none"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-3 border-b border-border-secondary/50">
        <div className="flex items-center gap-2">
          <Award className="size-4 text-primary" />
          <Text as="h2" size="md" weight="semibold" className="text-slate-900">
            Annual leave balances (pro-rata by contracted hours)
          </Text>
        </div>
        <Text size="md" variant="muted">
          Leave year Apr {leaveYear.startYear} &ndash; Mar{" "}
          {leaveYear.startYear + 1}
        </Text>
      </div>

      <div className="space-y-3.5 pt-1">
        {balances.length === 0 ? (
          <div className="py-6 text-center">
            <Text size="md" variant="muted">
              No staff records found.
            </Text>
          </div>
        ) : (
          balances.map((b) => {
            const takenPct =
              b.allowanceDays > 0
                ? Math.min(100, Math.round((b.takenDays / b.allowanceDays) * 100))
                : 0;
            const bookedPct =
              b.allowanceDays > 0
                ? Math.min(
                    100 - takenPct,
                    Math.round((b.bookedDays / b.allowanceDays) * 100),
                  )
                : 0;

            return (
              <div key={b.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-md">
                  <Text
                    as="span"
                    size="md"
                    weight="medium"
                    className="text-slate-900 truncate"
                  >
                    {b.name}
                  </Text>
                  <Text
                    as="span"
                    size="md"
                    weight="medium"
                    className="text-amber-700 shrink-0"
                  >
                    {b.remainingDays} of {b.allowanceDays} days left
                  </Text>
                </div>

                <div className="h-2.5 w-full bg-slate-200/70 rounded-full overflow-hidden flex">
                  {takenPct > 0 && (
                    <div
                      style={{ width: `${takenPct}%` }}
                      className="bg-primary h-full transition-all"
                      title={`Taken: ${b.takenDays} days`}
                    />
                  )}
                  {bookedPct > 0 && (
                    <div
                      style={{ width: `${bookedPct}%` }}
                      className="bg-amber-500 h-full transition-all"
                      title={`Booked / Pending: ${b.bookedDays} days`}
                    />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="flex items-center gap-4 pt-2 border-t border-border-secondary/40 text-md">
        <div className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-primary" />
          <Text size="md" variant="muted">
            Taken
          </Text>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-amber-500" />
          <Text size="md" variant="muted">
            Booked / Pending
          </Text>
        </div>
      </div>
    </Card>
  );
}
