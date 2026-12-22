"use client";

import React, { useState } from "react";
import { CalendarCheck2, Hand, Plus, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import {
  useClaimOpenShiftOfferMutation,
  useCreateStaffAvailabilityMutation,
  useDeleteStaffAvailabilityMutation,
  useGetEligibleOpenShiftsQuery,
  useGetStaffAvailabilityQuery,
} from "../../queries/shifts";
import { formatUkDate, formatUkTime } from "../../utils/uk-date-time";

const DAYS_OF_WEEK = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 0, label: "Sunday" },
];

export function StaffSelfServicePanel(): React.JSX.Element {
  const { toast } = useToast();
  const { data: eligibleOpenShifts = [] } = useGetEligibleOpenShiftsQuery();
  const { data: availability = [] } = useGetStaffAvailabilityQuery();

  const claimMutation = useClaimOpenShiftOfferMutation();
  const createAvailMutation = useCreateStaffAvailabilityMutation();
  const deleteAvailMutation = useDeleteStaffAvailabilityMutation();

  const [dayOfWeek, setDayOfWeek] = useState("1");
  const [preference, setPreference] = useState<
    "Available" | "Preferred" | "Unavailable"
  >("Preferred");

  const handleClaim = async (offerId: string) => {
    try {
      await claimMutation.mutateAsync({ id: offerId });
      toast({
        title: "Open Shift Claimed",
        description: "Your claim has been sent to the rota manager for approval.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not claim shift",
        description: err instanceof Error ? err.message : "Claim failed",
      });
    }
  };

  const handleAddAvailability = async () => {
    try {
      await createAvailMutation.mutateAsync({
        kind: "RecurringWeekly",
        dayOfWeek: Number(dayOfWeek),
        preference,
      });
      toast({ title: "Availability Saved" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Save Failed",
        description: err instanceof Error ? err.message : "Could not save availability",
      });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 font-sans">
      {/* Available Open Shifts to Claim */}
      <Card
        variant="white"
        className="rounded-2xl border-slate-200/90 p-5 shadow-xs space-y-3 gap-0"
      >
        <div className="flex items-center justify-between">
          <Text size="base" weight="bold" className="text-slate-900 flex items-center gap-2">
            <Hand className="size-4 text-emerald-700" />
            Available Open Shifts ({eligibleOpenShifts.length})
          </Text>
        </div>

        {eligibleOpenShifts.length === 0 ? (
          <EmptyState
            title="No eligible open shifts"
            description="Compliance-eligible open shifts broadcast to your branch or bank pool will appear here."
            className="py-4"
          />
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {eligibleOpenShifts.map((offer) => (
              <div
                key={offer.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 bg-slate-50/70"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Text size="sm" weight="bold" className="text-slate-900">
                      {offer.slot.operationalRole}
                    </Text>
                    <Badge variant="outline" className="text-xs shadow-none bg-white">
                      {offer.channel}
                    </Badge>
                  </div>
                  <Text size="xs" variant="muted">
                    {formatUkDate(new Date(offer.shift.startTime), {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    · {formatUkTime(offer.shift.startTime)}–
                    {formatUkTime(offer.shift.endTime)}
                    {offer.shift.wing?.name ? ` · ${offer.shift.wing.name}` : ""}
                  </Text>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={claimMutation.isPending}
                  onClick={() => handleClaim(offer.id)}
                  className="rounded-xl text-xs"
                >
                  Claim Shift
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Weekly Staff Availability */}
      <Card
        variant="white"
        className="rounded-2xl border-slate-200/90 p-5 shadow-xs space-y-3 gap-0"
      >
        <Text size="base" weight="bold" className="text-slate-900 flex items-center gap-2">
          <CalendarCheck2 className="size-4 text-emerald-700" />
          My Weekly Availability
        </Text>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={dayOfWeek} onValueChange={setDayOfWeek}>
            <SelectTrigger className="w-36 h-9 rounded-xl bg-white text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-white">
              {DAYS_OF_WEEK.map((d) => (
                <SelectItem key={d.value} value={String(d.value)}>
                  {d.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={preference}
            onValueChange={(v) =>
              setPreference(v as "Available" | "Preferred" | "Unavailable")
            }
          >
            <SelectTrigger className="w-36 h-9 rounded-xl bg-white text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-white">
              <SelectItem value="Preferred">Preferred</SelectItem>
              <SelectItem value="Available">Available</SelectItem>
              <SelectItem value="Unavailable">Unavailable</SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={createAvailMutation.isPending}
            onClick={handleAddAvailability}
            className="h-9 rounded-xl gap-1 text-xs"
          >
            <Plus className="size-3.5" /> Add
          </Button>
        </div>

        {availability.length === 0 ? (
          <Text size="sm" variant="muted">
            No availability preferences recorded yet.
          </Text>
        ) : (
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {availability.map((item) => {
              const dayLabel =
                item.kind === "DateOverride" && item.specificDate
                  ? String(item.specificDate).slice(0, 10)
                  : DAYS_OF_WEEK.find((d) => d.value === item.dayOfWeek)?.label ??
                    "Day";
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {dayLabel}
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        item.preference === "Preferred"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200 shadow-none"
                          : item.preference === "Unavailable"
                            ? "bg-rose-50 text-rose-800 border-rose-200 shadow-none"
                            : "bg-sky-50 text-sky-800 border-sky-200 shadow-none"
                      }
                    >
                      {item.preference}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteAvailMutation.mutate(item.id)}
                    className="h-7 px-2 text-rose-600"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
