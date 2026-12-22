"use client";

import React, { useState } from "react";
import { Check, X } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Text,
} from "@repo/ui/components/ui";
import type { OpenShiftOfferItem } from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import {
  formatShiftUkTimeRange,
  getShiftUkDateKey,
} from "./rotaWorkspaceUtils";

interface OpenShiftOffersListProps {
  offers: OpenShiftOfferItem[];
  canManageRequests: boolean;
  isReviewing: boolean;
  isWithdrawing: boolean;
  overrideRequiredIds?: Record<string, boolean>;
  onReview: (
    id: string,
    decision: "Approved" | "Rejected",
    overrideReason?: string,
  ) => void;
  onWithdraw: (id: string) => void;
}

export function OpenShiftOffersList({
  offers,
  canManageRequests,
  isReviewing,
  isWithdrawing,
  overrideRequiredIds = {},
  onReview,
  onWithdraw,
}: OpenShiftOffersListProps): React.JSX.Element {
  const [overrideReasons, setOverrideReasons] = useState<
    Record<string, string>
  >({});

  return (
    <Card
      variant="white"
      className="p-4 rounded-2xl border-slate-200/80 shadow-xs space-y-3 gap-0"
    >
      {offers.length === 0 ? (
        <EmptyState
          title="No open shift broadcasts"
          description="Broadcast an open slot to internal or bank staff to review claims here."
        />
      ) : (
        offers.map((offer) => (
          <div
            key={offer.id}
            className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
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
                {getShiftUkDateKey(offer.shift as unknown as Shift)} ·{" "}
                {formatShiftUkTimeRange(
                  offer.shift.startTime,
                  offer.shift.endTime,
                )}
                {offer.claimedBy
                  ? ` · Claimed by ${offer.claimedBy.fullName}`
                  : ""}
              </Text>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {offer.status === "Claimed" && canManageRequests && (
                <>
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
                    disabled={isReviewing}
                    onClick={() =>
                      onReview(offer.id, "Approved", overrideReasons[offer.id])
                    }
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
                    disabled={isReviewing}
                    onClick={() => onReview(offer.id, "Rejected")}
                    className="rounded-lg gap-1 text-xs text-rose-700 border-rose-200"
                  >
                    <X className="size-3.5" /> Reject
                  </Button>
                </>
              )}
              {offer.status === "Open" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isWithdrawing}
                  onClick={() => onWithdraw(offer.id)}
                  className="rounded-lg text-xs"
                >
                  Withdraw
                </Button>
              )}
            </div>
          </div>
        ))
      )}
    </Card>
  );
}
