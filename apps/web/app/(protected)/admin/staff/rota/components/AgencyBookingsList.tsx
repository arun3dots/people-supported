"use client";

import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Text,
} from "@repo/ui/components/ui";
import type { AgencyBookingItem } from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import {
  formatShiftUkTimeRange,
  getShiftUkDateKey,
} from "./rotaWorkspaceUtils";

interface AgencyBookingsListProps {
  bookings: AgencyBookingItem[];
  canManageAgency: boolean;
  isCancelling: boolean;
  onCancelBooking: (bookingId: string, reason: string) => void;
}

export function AgencyBookingsList({
  bookings,
  canManageAgency,
  isCancelling,
  onCancelBooking,
}: AgencyBookingsListProps): React.JSX.Element {
  const [cancelReason, setCancelReason] = useState<Record<string, string>>({});

  return (
    <Card
      variant="white"
      className="p-4 rounded-2xl border-slate-200/80 shadow-xs space-y-3 gap-0"
    >
      {bookings.length === 0 ? (
        <EmptyState
          title="No agency bookings in this period"
          description="Book external agency workers on unfilled slots to track NMC/DBS/RTW checks and spend."
        />
      ) : (
        bookings.map((b) => (
          <div
            key={b.id}
            className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Text size="sm" weight="bold" className="text-slate-900">
                  {b.workerName} · {b.agencyName}
                </Text>
                <Badge variant="outline" className="text-xs shadow-none">
                  {b.operationalRole}
                </Badge>
                <Badge
                  variant="outline"
                  className={
                    b.status === "Cancelled"
                      ? "text-xs bg-slate-100 text-slate-600 shadow-none"
                      : "text-xs bg-indigo-50 text-indigo-800 border-indigo-200 shadow-none"
                  }
                >
                  {b.status}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                {b.shift && (
                  <span>
                    {getShiftUkDateKey(b.shift as unknown as Shift)} ·{" "}
                    {formatShiftUkTimeRange(
                      b.shift.startTime,
                      b.shift.endTime,
                    )}
                  </span>
                )}
                {b.nmcPin && <span>NMC: {b.nmcPin}</span>}
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <ShieldCheck className="size-3.5" />
                  DBS: {b.dbsVerified ? "Yes" : "No"} · RTW:{" "}
                  {b.rtwVerified ? "Yes" : "No"}
                </span>
                {b.estimatedCost != null && (
                  <span className="font-semibold text-slate-800">
                    Est. £{b.estimatedCost.toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            {canManageAgency && b.status !== "Cancelled" && (
              <div className="flex items-center gap-2">
                <Input
                  value={cancelReason[b.id] ?? ""}
                  onChange={(e) =>
                    setCancelReason((prev) => ({
                      ...prev,
                      [b.id]: e.target.value,
                    }))
                  }
                  placeholder="Cancel reason..."
                  className="h-8 w-44 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isCancelling}
                  onClick={() =>
                    onCancelBooking(
                      b.id,
                      (cancelReason[b.id] ?? "").trim() ||
                        "Cancelled by rota manager",
                    )
                  }
                  className="rounded-lg text-xs text-rose-700 border-rose-200 shrink-0"
                >
                  Cancel &amp; Reopen
                </Button>
              </div>
            )}
          </div>
        ))
      )}
    </Card>
  );
}
