"use client";

import React, { useState } from "react";
import { ArrowLeftRight, Check, X } from "lucide-react";
import { toUkDateKey } from "@repo/rota-engine";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Text,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import {
  useCancelShiftSwapMutation,
  useGetShiftSwapsQuery,
  useReviewShiftSwapManagerMutation,
} from "../../../../../../lib/queries/shifts";
import {
  extractRotaApiError,
  formatShiftUkTimeRange,
} from "../../rota/components/rotaWorkspaceUtils";

export function AdminShiftSwapsTab(): React.JSX.Element {
  const { toast } = useToast();
  const { data: swaps = [], isLoading } = useGetShiftSwapsQuery();
  const reviewMutation = useReviewShiftSwapManagerMutation();
  const cancelMutation = useCancelShiftSwapMutation();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [overrideReasons, setOverrideReasons] = useState<
    Record<string, string>
  >({});
  const [overrideRequiredIds, setOverrideRequiredIds] = useState<
    Record<string, boolean>
  >({});

  const handleReview = async (
    id: string,
    decision: "Approved" | "Rejected",
  ) => {
    const needsOverride = Boolean(overrideRequiredIds[id]);
    const overrideReason = overrideReasons[id]?.trim() || undefined;
    if (decision === "Approved" && needsOverride && (!overrideReason || overrideReason.length < 3)) {
      toast({
        variant: "destructive",
        title: "Override Reason Required",
        description: "Enter an audited compliance override reason (min 3 chars).",
      });
      return;
    }
    try {
      await reviewMutation.mutateAsync({
        id,
        data: {
          decision,
          managerNote: notes[id]?.trim() || null,
          ...(decision === "Approved" && overrideReason ? { overrideReason } : {}),
        },
      });
      setOverrideRequiredIds((prev) => ({ ...prev, [id]: false }));
      toast({
        title: `Shift Swap ${decision}`,
        description:
          decision === "Approved"
            ? "Slots atomically swapped and staff notified."
            : "Shift swap request rejected.",
      });
    } catch (err) {
      const parsed = extractRotaApiError(err);
      if (parsed.code === "COMPLIANCE_OVERRIDE_REQUIRED") {
        setOverrideRequiredIds((prev) => ({ ...prev, [id]: true }));
      }
      toast({
        variant: "destructive",
        title: "Review Failed",
        description: parsed.message,
      });
    }
  };

  const handleCancelPendingPeer = async (id: string) => {
    try {
      await cancelMutation.mutateAsync(id);
      toast({
        title: "Swap Request Cancelled",
        description: "Pending peer swap request has been cancelled.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Cancel Failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  if (isLoading) {
    return <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />;
  }

  return (
    <Card
      variant="white"
      className="p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3 font-sans gap-0"
    >
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <ArrowLeftRight className="size-4 text-emerald-700" />
          <Text size="base" weight="semibold" className="text-slate-900">
            Peer Shift Swaps &amp; Cover Requests ({swaps.length})
          </Text>
        </div>
      </div>

      {swaps.length === 0 ? (
        <EmptyState
          title="No shift swap or cover requests"
          description="Peer-accepted shift swaps and cover requests awaiting manager approval will appear here."
        />
      ) : (
        <div className="space-y-3">
          {swaps.map((sw) => {
            const isPendingManager = sw.status === "PendingManager";
            const isPendingPeer = sw.status === "PendingPeer";
            const shiftStart = sw.requesterSlot?.shift?.startTime;
            const shiftEnd = sw.requesterSlot?.shift?.endTime;
            return (
              <div
                key={sw.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Text size="sm" weight="bold" className="text-slate-900">
                      {sw.requesterUser?.fullName || "Staff"}
                      {sw.targetUser
                        ? ` ⇄ ${sw.targetUser.fullName}`
                        : " (Open Cover)"}
                    </Text>
                    <Badge variant="outline" className="text-xs shadow-none">
                      {sw.requestType}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={
                        sw.status === "Approved"
                          ? "text-xs bg-emerald-50 text-emerald-800 border-emerald-200 shadow-none"
                          : sw.status === "Rejected" || sw.status === "Cancelled"
                            ? "text-xs bg-rose-50 text-rose-800 border-rose-200 shadow-none"
                            : "text-xs bg-amber-50 text-amber-800 border-amber-200 shadow-none"
                      }
                    >
                      {sw.status}
                    </Badge>
                  </div>

                  <Text size="xs" variant="muted">
                    {sw.requesterSlot?.operationalRole || "Shift"}
                    {shiftStart && shiftEnd
                      ? ` · ${toUkDateKey(shiftStart)} (${formatShiftUkTimeRange(shiftStart, shiftEnd)})`
                      : ""}
                    {sw.requesterSlot?.shift?.wing?.name
                      ? ` · ${sw.requesterSlot.shift.wing.name}`
                      : ""}
                  </Text>
                  {sw.reason && (
                    <Text size="xs" className="text-slate-600">
                      Reason: {sw.reason}
                    </Text>
                  )}
                </div>

                {isPendingManager && (
                  <div className="flex flex-wrap items-center gap-2">
                    {overrideRequiredIds[sw.id] && (
                      <Input
                        value={overrideReasons[sw.id] ?? ""}
                        onChange={(e) =>
                          setOverrideReasons((prev) => ({
                            ...prev,
                            [sw.id]: e.target.value,
                          }))
                        }
                        placeholder="Compliance override reason (required)..."
                        className="h-8 w-56 text-xs border-amber-300"
                      />
                    )}
                    <Input
                      value={notes[sw.id] ?? ""}
                      onChange={(e) =>
                        setNotes((prev) => ({
                          ...prev,
                          [sw.id]: e.target.value,
                        }))
                      }
                      placeholder="Manager note (optional)"
                      className="h-8 w-44 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={reviewMutation.isPending}
                      onClick={() => handleReview(sw.id, "Approved")}
                      className="rounded-lg gap-1 text-xs"
                    >
                      <Check className="size-3.5" />
                      {overrideRequiredIds[sw.id] ? "Approve w/ Override" : "Approve"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={reviewMutation.isPending}
                      onClick={() => handleReview(sw.id, "Rejected")}
                      className="rounded-lg gap-1 text-xs text-rose-700 border-rose-200"
                    >
                      <X className="size-3.5" /> Reject
                    </Button>
                  </div>
                )}

                {isPendingPeer && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500">
                      Awaiting peer response
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={cancelMutation.isPending}
                      onClick={() => handleCancelPendingPeer(sw.id)}
                      className="rounded-lg gap-1 text-xs text-rose-700 border-rose-200"
                    >
                      <X className="size-3.5" /> Cancel Swap
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
