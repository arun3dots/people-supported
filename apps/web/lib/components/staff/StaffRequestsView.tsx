"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
  Timer,
  XCircle,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Text } from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import { cn } from "@repo/ui/lib/utils";
import { useAuth } from "../../context/AuthContext";
import {
  useCancelShiftSwapMutation,
  useGetLeaveRequestsQuery,
  useGetMyShiftsQuery,
  useGetShiftSwapsQuery,
  useRespondShiftSwapPeerMutation,
  type LeaveRequestItem,
} from "../../queries/shifts";
import { ShiftRequestDialog } from "./ShiftRequestDialog";
import { StaffSelfServicePanel } from "./StaffSelfServicePanel";
import { StaffSwapsSection } from "./StaffSwapsSection";

type RequestFilter = "ALL" | "PENDING" | "APPROVED" | "REJECTED";
type SectionTab = "leave" | "swaps" | "open-availability";

function isDeclinedOrRejected(status: string): boolean {
  return status === "Declined" || status === "Rejected" || status === "Cancelled";
}

export function StaffRequestsView() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: leaveRequests = [], isLoading: leaveLoading } =
    useGetLeaveRequestsQuery();
  const { data: shiftSwaps = [], isLoading: swapsLoading } =
    useGetShiftSwapsQuery();
  const { data: myShifts = [] } = useGetMyShiftsQuery();
  const respondPeerMutation = useRespondShiftSwapPeerMutation();
  const cancelSwapMutation = useCancelShiftSwapMutation();

  const [section, setSection] = useState<SectionTab>("leave");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [filter, setFilter] = useState<RequestFilter>("ALL");

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of leaveRequests) {
      if (r.status === "Approved") approved++;
      else if (isDeclinedOrRejected(r.status)) rejected++;
      else pending++;
    }
    return { all: leaveRequests.length, pending, approved, rejected };
  }, [leaveRequests]);

  const filteredLeave = useMemo(() => {
    if (filter === "ALL") return leaveRequests;
    if (filter === "PENDING")
      return leaveRequests.filter((r) => r.status === "Pending");
    if (filter === "APPROVED")
      return leaveRequests.filter((r) => r.status === "Approved");
    return leaveRequests.filter((r) => isDeclinedOrRejected(r.status));
  }, [leaveRequests, filter]);

  const handlePeerRespond = async (swapId: string, accept: boolean) => {
    try {
      await respondPeerMutation.mutateAsync({ id: swapId, data: { accept } });
      toast({
        title: accept ? "Swap Accepted" : "Swap Declined",
        description: accept
          ? "Sent to rota manager for final compliance check and approval."
          : "You declined the peer swap request.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Action Failed",
        description: err instanceof Error ? err.message : "Could not respond",
      });
    }
  };

  const handleCancelSwap = async (swapId: string) => {
    try {
      await cancelSwapMutation.mutateAsync(swapId);
      toast({ title: "Swap request cancelled" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Cancel Failed",
        description: err instanceof Error ? err.message : "Could not cancel",
      });
    }
  };

  const getStatusBadge = (status: string) => {
    if (status === "Approved") {
      return (
        <Badge variant="outline" state="success" className="px-2 py-0.5 text-xs shadow-none">
          Approved
        </Badge>
      );
    }
    if (isDeclinedOrRejected(status)) {
      return (
        <Badge variant="outline" state="danger" className="px-2 py-0.5 text-xs shadow-none">
          {status}
        </Badge>
      );
    }
    return (
      <Badge variant="outline" state="warning" className="px-2 py-0.5 text-xs shadow-none">
        {status}
      </Badge>
    );
  };

  return (
    <div className="space-y-6 font-sans mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Text size="xl" weight="bold" className="tracking-tight text-slate-900">
            My Leave, Swaps &amp; Availability
          </Text>
          <Text variant="subdued" size="md">
            Submit leave requests, manage peer shift swaps, claim open shifts,
            and update weekly availability.
          </Text>
        </div>
        <Button variant="primary" onClick={() => setIsDialogOpen(true)}>
          <Plus className="size-4" /> New Request
        </Button>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={section === "leave" ? "primary" : "outline"}
          onClick={() => setSection("leave")}
          className="rounded-xl"
        >
          Leave Requests ({leaveRequests.length})
        </Button>
        <Button
          type="button"
          size="sm"
          variant={section === "swaps" ? "primary" : "outline"}
          onClick={() => setSection("swaps")}
          className="rounded-xl gap-1.5"
        >
          <ArrowLeftRight className="size-3.5" /> Shift Swaps &amp; Cover ({shiftSwaps.length})
        </Button>
        <Button
          type="button"
          size="sm"
          variant={section === "open-availability" ? "primary" : "outline"}
          onClick={() => setSection("open-availability")}
          className="rounded-xl"
        >
          Open Shifts &amp; Availability
        </Button>
      </div>

      {section === "open-availability" && <StaffSelfServicePanel />}

      {section === "swaps" && (
        <StaffSwapsSection
          shiftSwaps={shiftSwaps}
          isLoading={swapsLoading}
          currentUserId={user?.userId}
          isResponding={respondPeerMutation.isPending}
          isCancelling={cancelSwapMutation.isPending}
          onPeerRespond={handlePeerRespond}
          onCancelSwap={handleCancelSwap}
          renderStatusBadge={getStatusBadge}
        />
      )}

      {section === "leave" && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { id: "ALL" as const, label: "All leave", count: counts.all, color: "text-slate-900" },
              { id: "PENDING" as const, label: "Pending", count: counts.pending, color: "text-amber-700" },
              { id: "APPROVED" as const, label: "Approved", count: counts.approved, color: "text-emerald-700" },
              { id: "REJECTED" as const, label: "Declined / Cancelled", count: counts.rejected, color: "text-rose-600" },
            ].map((tab) => (
              <Card
                key={tab.id}
                variant="white"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  "p-4 rounded-2xl cursor-pointer transition-all flex flex-col justify-between min-h-20 text-left gap-0",
                  filter === tab.id
                    ? "ring-2 ring-emerald-800 border-emerald-800 shadow-sm"
                    : "border border-slate-200/90 hover:border-slate-300 shadow-xs",
                )}
              >
                <Text size="sm" weight="semibold" className="text-slate-700">
                  {tab.label}
                </Text>
                <Text size="2xl" weight="bold" className={cn("mt-1", tab.color)}>
                  {tab.count}
                </Text>
              </Card>
            ))}
          </div>

          <div className="space-y-3">
            {leaveLoading ? (
              <div className="h-28 rounded-2xl bg-slate-100 animate-pulse" />
            ) : filteredLeave.length === 0 ? (
              <Card variant="white" className="rounded-2xl border-dashed border-2 border-slate-200 p-10 text-center">
                <EmptyState
                  title="No leave requests"
                  description="Submit a request for annual leave, training, TOIL, or sickness."
                />
              </Card>
            ) : (
              filteredLeave.map((req: LeaveRequestItem) => (
                <Card
                  key={req.id}
                  variant="white"
                  className="rounded-2xl border border-slate-200/90 shadow-xs p-4 gap-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="size-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
                        <Calendar className="size-4" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Text size="md" weight="bold" className="text-slate-900">
                            {req.type}
                          </Text>
                          {getStatusBadge(req.status)}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3.5 text-slate-400" />
                            {String(req.startDate).slice(0, 10)} –{" "}
                            {String(req.endDate).slice(0, 10)}
                          </span>
                          {req.reason && (
                            <span className="inline-flex items-center gap-1">
                              <AlertCircle className="size-3.5 text-slate-400" />
                              {req.reason}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="size-8 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100 shrink-0">
                      {req.status === "Approved" ? (
                        <CheckCircle2 className="size-4 text-emerald-600" />
                      ) : isDeclinedOrRejected(req.status) ? (
                        <XCircle className="size-4 text-rose-600" />
                      ) : (
                        <Timer className="size-4 text-amber-600" />
                      )}
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        </>
      )}

      <ShiftRequestDialog
        isOpen={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        myShifts={myShifts}
      />
    </div>
  );
}
