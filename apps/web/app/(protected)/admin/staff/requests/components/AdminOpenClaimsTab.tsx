"use client";

import React, { useState } from "react";
import { Check, Megaphone, X } from "lucide-react";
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
  useGetOpenShiftOffersQuery,
  useReviewOpenShiftOfferMutation,
} from "../../../../../../lib/queries/shifts";
import {
  extractRotaApiError,
  formatShiftUkTimeRange,
} from "../../rota/components/rotaWorkspaceUtils";

export function AdminOpenClaimsTab(): React.JSX.Element {
  const { toast } = useToast();
  const { data: offers = [], isLoading } = useGetOpenShiftOffersQuery();
  const reviewMutation = useReviewOpenShiftOfferMutation();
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
          ...(decision === "Approved" && overrideReason ? { overrideReason } : {}),
        },
      });
      setOverrideRequiredIds((prev) => ({ ...prev, [id]: false }));
      toast({
        title: `Open Shift Claim ${decision}`,
        description:
          decision === "Approved"
            ? "Staff member assigned to the shift slot."
            : "Claim rejected and slot kept open.",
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

  if (isLoading) {
    return <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />;
  }

  return (
    <Card
      variant="white"
      className="p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3 font-sans gap-0"
    >
      <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
        <Megaphone className="size-4 text-emerald-700" />
        <Text size="base" weight="semibold" className="text-slate-900">
          Open Shift Broadcasts &amp; Staff Claims ({offers.length})
        </Text>
      </div>

      {offers.length === 0 ? (
        <EmptyState
          title="No open shift claims"
          description="When internal or bank staff claim broadcast open shifts, review them here."
        />
      ) : (
        <div className="space-y-3">
          {offers.map((offer) => (
            <div
              key={offer.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Text size="sm" weight="bold" className="text-slate-900">
                    {offer.slot.operationalRole}
                  </Text>
                  <Badge variant="outline" className="text-xs shadow-none">
                    {offer.channel}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={
                      offer.status === "Claimed"
                        ? "text-xs bg-sky-50 text-sky-800 border-sky-200 shadow-none"
                        : offer.status === "Approved"
                          ? "text-xs bg-emerald-50 text-emerald-800 border-emerald-200 shadow-none"
                          : "text-xs bg-slate-50 text-slate-700 border-slate-200 shadow-none"
                    }
                  >
                    {offer.status}
                  </Badge>
                </div>
                <Text size="xs" variant="muted">
                  {toUkDateKey(offer.shift.startTime)} ·{" "}
                  {formatShiftUkTimeRange(
                    offer.shift.startTime,
                    offer.shift.endTime,
                  )}
                  {offer.shift.wing?.name ? ` · ${offer.shift.wing.name}` : ""}
                  {offer.claimedBy
                    ? ` · Claimed by ${offer.claimedBy.fullName}`
                    : ""}
                </Text>
              </div>

              {offer.status === "Claimed" && (
                <div className="flex flex-wrap items-center gap-2">
                  {overrideRequiredIds[offer.id] && (
                    <Input
                      value={overrideReasons[offer.id] ?? ""}
                      onChange={(e) =>
                        setOverrideReasons((prev) => ({
                          ...prev,
                          [offer.id]: e.target.value,
                        }))
                      }
                      placeholder="Compliance override reason..."
                      className="h-8 w-52 text-xs border-amber-300"
                    />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    disabled={reviewMutation.isPending}
                    onClick={() => handleReview(offer.id, "Approved")}
                    className="rounded-lg gap-1 text-xs"
                  >
                    <Check className="size-3.5" />
                    {overrideRequiredIds[offer.id]
                      ? "Approve w/ Override"
                      : "Approve"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={reviewMutation.isPending}
                    onClick={() => handleReview(offer.id, "Rejected")}
                    className="rounded-lg gap-1 text-xs text-rose-700 border-rose-200"
                  >
                    <X className="size-3.5" /> Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
