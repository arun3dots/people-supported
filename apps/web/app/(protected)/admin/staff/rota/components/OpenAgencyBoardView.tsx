"use client";

import React, { useMemo, useState } from "react";
import { Building2, Megaphone, UserPlus } from "lucide-react";
import { Badge, Button, Card, EmptyState, Text } from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import {
  useCancelAgencyBookingMutation,
  useCreateOpenShiftOfferMutation,
  useGetAgencyBookingsQuery,
  useGetAgencySummaryQuery,
  useGetOpenShiftOffersQuery,
  useReviewOpenShiftOfferMutation,
  useWithdrawOpenShiftOfferMutation,
} from "../../../../../../lib/queries/shifts";
import type { ShiftRoleSlotItem } from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import { AgencyBookingsList } from "./AgencyBookingsList";
import { OpenShiftOffersList } from "./OpenShiftOffersList";
import {
  extractRotaApiError,
  formatShiftUkTimeRange,
  getShiftUkDateKey,
} from "./rotaWorkspaceUtils";

interface OpenAgencyBoardViewProps {
  branchId?: string;
  fromIso: string;
  toIso: string;
  shifts: Shift[];
  canManageAgency: boolean;
  canManageRequests: boolean;
  isLocked: boolean;
  onAssignSlot: (shift: Shift, slot: ShiftRoleSlotItem) => void;
  onBookAgency: (shift: Shift, slot: ShiftRoleSlotItem) => void;
}

export function OpenAgencyBoardView({
  branchId,
  fromIso,
  toIso,
  shifts,
  canManageAgency,
  canManageRequests,
  isLocked,
  onAssignSlot,
  onBookAgency,
}: OpenAgencyBoardViewProps): React.JSX.Element {
  const { toast } = useToast();
  const [subTab, setSubTab] = useState<"open" | "offers" | "agency">("open");
  const [overrideRequiredOfferIds, setOverrideRequiredOfferIds] = useState<
    Record<string, boolean>
  >({});

  const { data: offers = [] } = useGetOpenShiftOffersQuery({ branchId });
  const { data: bookings = [] } = useGetAgencyBookingsQuery({
    branchId,
    from: fromIso,
    to: toIso,
  });
  const { data: summary } = useGetAgencySummaryQuery({
    branchId,
    from: fromIso,
    to: toIso,
  });

  const broadcastMutation = useCreateOpenShiftOfferMutation();
  const reviewOfferMutation = useReviewOpenShiftOfferMutation();
  const withdrawOfferMutation = useWithdrawOpenShiftOfferMutation();
  const cancelAgencyMutation = useCancelAgencyBookingMutation();

  const openSlots = useMemo(() => {
    const list: Array<{ shift: Shift; slot: ShiftRoleSlotItem }> = [];
    for (const shift of shifts) {
      if (shift.status === "Cancelled") continue;
      for (const slot of shift.slots ?? []) {
        if (slot.slotStatus === "Open" || slot.slotStatus === "Offered") {
          list.push({ shift, slot });
        }
      }
    }
    return list;
  }, [shifts]);

  const handleBroadcast = async (
    slotId: string,
    channel: "InternalPool" | "BankPool",
  ) => {
    try {
      await broadcastMutation.mutateAsync({ slotId, channel });
      toast({
        title: "Open Shift Broadcast",
        description: `Eligible ${channel === "BankPool" ? "bank" : "internal"} staff notified.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Broadcast failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  const handleReviewOffer = async (
    id: string,
    decision: "Approved" | "Rejected",
    overrideReason?: string,
  ) => {
    try {
      await reviewOfferMutation.mutateAsync({
        id,
        data: {
          decision,
          ...(decision === "Approved" && overrideReason?.trim()
            ? { overrideReason: overrideReason.trim() }
            : {}),
        },
      });
      setOverrideRequiredOfferIds((prev) => ({ ...prev, [id]: false }));
      toast({
        title: `Claim ${decision}`,
        description: `Open shift claim has been ${decision.toLowerCase()}.`,
      });
    } catch (err) {
      const parsed = extractRotaApiError(err);
      if (parsed.code === "COMPLIANCE_OVERRIDE_REQUIRED") {
        setOverrideRequiredOfferIds((prev) => ({ ...prev, [id]: true }));
      }
      toast({
        variant: "destructive",
        title: "Review failed",
        description: parsed.message,
      });
    }
  };

  const handleCancelAgency = async (bookingId: string, reason: string) => {
    try {
      await cancelAgencyMutation.mutateAsync({
        id: bookingId,
        data: { reason, reopenSlot: true },
      });
      toast({
        title: "Agency Booking Cancelled",
        description: "The booking was cancelled and the slot re-opened.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Cancellation failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  return (
    <div className="space-y-4 font-sans">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
          <Text size="xs" variant="muted" weight="semibold">
            Unfilled Open Slots
          </Text>
          <Text size="2xl" weight="bold" className="text-amber-700">
            {openSlots.length}
          </Text>
        </Card>
        <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
          <Text size="xs" variant="muted" weight="semibold">
            Pending Staff Claims
          </Text>
          <Text size="2xl" weight="bold" className="text-sky-700">
            {offers.filter((o) => o.status === "Claimed").length}
          </Text>
        </Card>
        <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
          <Text size="xs" variant="muted" weight="semibold">
            Active Agency Shifts
          </Text>
          <Text size="2xl" weight="bold" className="text-indigo-700">
            {summary?.activeBookings ?? 0} ({summary?.totalHours ?? 0}h)
          </Text>
        </Card>
        <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
          <Text size="xs" variant="muted" weight="semibold">
            Est. Agency Spend
          </Text>
          <Text size="2xl" weight="bold" className="text-slate-900">
            £{(summary?.totalEstimatedCost ?? 0).toFixed(2)}
          </Text>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "open", label: `Unfilled Slots (${openSlots.length})` },
            { id: "offers", label: `Broadcasts & Claims (${offers.length})` },
            { id: "agency", label: `External Agency (${bookings.length})` },
          ] as const
        ).map((item) => (
          <Button
            key={item.id}
            type="button"
            variant={subTab === item.id ? "primary" : "outline"}
            size="sm"
            onClick={() => setSubTab(item.id)}
            className="rounded-xl"
          >
            {item.label}
          </Button>
        ))}
      </div>

      {subTab === "open" && (
        <Card
          variant="white"
          className="p-4 rounded-2xl border-slate-200/80 shadow-xs space-y-3 gap-0"
        >
          {openSlots.length === 0 ? (
            <EmptyState
              title="No unfilled open slots"
              description="All shift role slots in this date range are filled."
            />
          ) : (
            openSlots.map(({ shift, slot }) => (
              <div
                key={slot.id}
                className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Text size="sm" weight="bold" className="text-slate-900">
                      {slot.operationalRole}
                    </Text>
                    <Badge
                      variant="outline"
                      className="text-xs bg-amber-50 text-amber-800 border-amber-200 shadow-none"
                    >
                      {slot.slotStatus}
                    </Badge>
                    {slot.requiresNmcPin && (
                      <Badge
                        variant="outline"
                        className="text-xs bg-indigo-50 text-indigo-800 border-indigo-200 shadow-none"
                      >
                        NMC PIN Required
                      </Badge>
                    )}
                  </div>
                  <Text size="xs" variant="muted">
                    {getShiftUkDateKey(shift)} ·{" "}
                    {formatShiftUkTimeRange(shift.startTime, shift.endTime)}
                    {shift.wing?.name ? ` · ${shift.wing.name}` : ""}
                  </Text>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isLocked}
                    onClick={() => onAssignSlot(shift, slot)}
                    className="rounded-lg gap-1 text-xs"
                  >
                    <UserPlus className="size-3.5" /> Assign Staff
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isLocked || broadcastMutation.isPending}
                    onClick={() => handleBroadcast(slot.id, "InternalPool")}
                    className="rounded-lg gap-1 text-xs"
                  >
                    <Megaphone className="size-3.5" /> Broadcast Branch
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isLocked || broadcastMutation.isPending}
                    onClick={() => handleBroadcast(slot.id, "BankPool")}
                    className="rounded-lg gap-1 text-xs text-emerald-800 border-emerald-200"
                  >
                    <Megaphone className="size-3.5" /> Bank Pool
                  </Button>
                  {canManageAgency && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={isLocked}
                      onClick={() => onBookAgency(shift, slot)}
                      className="rounded-lg gap-1 text-xs"
                    >
                      <Building2 className="size-3.5" /> Book Agency
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </Card>
      )}

      {subTab === "offers" && (
        <OpenShiftOffersList
          offers={offers}
          canManageRequests={canManageRequests}
          isReviewing={reviewOfferMutation.isPending}
          isWithdrawing={withdrawOfferMutation.isPending}
          overrideRequiredIds={overrideRequiredOfferIds}
          onReview={handleReviewOffer}
          onWithdraw={(id) => withdrawOfferMutation.mutate(id)}
        />
      )}

      {subTab === "agency" && (
        <AgencyBookingsList
          bookings={bookings}
          canManageAgency={canManageAgency}
          isCancelling={cancelAgencyMutation.isPending}
          onCancelBooking={handleCancelAgency}
        />
      )}
    </div>
  );
}
