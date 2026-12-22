"use client";

import React from "react";
import { Check, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Text } from "@repo/ui/components/ui";
import type { ShiftSwapRequestItem } from "../../types/rota";
import { formatUkDate, formatUkTime } from "../../utils/uk-date-time";

interface StaffSwapsSectionProps {
  shiftSwaps: ShiftSwapRequestItem[];
  isLoading: boolean;
  currentUserId?: string;
  isResponding: boolean;
  isCancelling: boolean;
  onPeerRespond: (swapId: string, accept: boolean) => void;
  onCancelSwap: (swapId: string) => void;
  renderStatusBadge: (status: string) => React.ReactNode;
}

export function StaffSwapsSection({
  shiftSwaps,
  isLoading,
  currentUserId,
  isResponding,
  isCancelling,
  onPeerRespond,
  onCancelSwap,
  renderStatusBadge,
}: StaffSwapsSectionProps): React.JSX.Element {
  if (isLoading) {
    return <div className="h-32 rounded-2xl bg-slate-100 animate-pulse" />;
  }

  if (shiftSwaps.length === 0) {
    return (
      <Card
        variant="white"
        className="rounded-2xl border-dashed border-2 border-slate-200 p-10 text-center"
      >
        <EmptyState
          title="No shift swaps or cover requests"
          description="Use New Request or My Rota to propose a peer swap or request cover."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {shiftSwaps.map((sw) => {
        const isIncomingPeer =
          sw.status === "PendingPeer" && sw.targetUserId === currentUserId;
        const isOwnPending =
          sw.requesterUserId === currentUserId &&
          (sw.status === "PendingPeer" || sw.status === "PendingManager");
        const startStr = sw.requesterSlot?.shift?.startTime;
        const endStr = sw.requesterSlot?.shift?.endTime;

        return (
          <Card
            key={sw.id}
            variant="white"
            className="rounded-2xl border border-slate-200/90 shadow-xs p-4 gap-0"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Text size="md" weight="bold" className="text-slate-900">
                    {sw.requestType}: {sw.requesterUser?.fullName || "Staff"}
                    {sw.targetUser ? ` ⇄ ${sw.targetUser.fullName}` : ""}
                  </Text>
                  {renderStatusBadge(sw.status)}
                </div>
                {startStr && endStr && (
                  <Text size="sm" variant="muted">
                    {formatUkDate(new Date(startStr), {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}{" "}
                    · {formatUkTime(startStr)}–{formatUkTime(endStr)}
                  </Text>
                )}
                {sw.reason && (
                  <Text size="xs" className="text-slate-600">
                    {sw.reason}
                  </Text>
                )}
                {sw.managerNote && (
                  <Badge
                    variant="outline"
                    className="text-xs bg-slate-50 text-slate-700 border-slate-200 shadow-none"
                  >
                    Manager note: {sw.managerNote}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isIncomingPeer && (
                  <>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={isResponding}
                      onClick={() => onPeerRespond(sw.id, true)}
                      className="rounded-xl gap-1 text-xs"
                    >
                      <Check className="size-3.5" /> Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isResponding}
                      onClick={() => onPeerRespond(sw.id, false)}
                      className="rounded-xl gap-1 text-xs text-rose-700 border-rose-200"
                    >
                      <X className="size-3.5" /> Decline
                    </Button>
                  </>
                )}
                {isOwnPending && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isCancelling}
                    onClick={() => onCancelSwap(sw.id)}
                    className="rounded-xl text-xs"
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
