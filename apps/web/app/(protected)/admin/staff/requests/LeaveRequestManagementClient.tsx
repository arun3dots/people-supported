"use client";

import React, { useMemo, useState } from "react";
import { Download, Plus, RotateCcw, Search } from "lucide-react";
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import { DataTable } from "../../../../../lib/components/shared/DataTable";
import {
  useGetLeaveRequestsQuery,
  useGetOpenShiftOffersQuery,
  useGetShiftsQuery,
  useGetShiftSwapsQuery,
  useUpdateLeaveRequestStatusMutation,
  type LeaveRequestItem,
} from "../../../../../lib/queries/shifts";
import { useGetStaffQuery } from "../../../../../lib/queries/staff";
import { useGetPropertiesQuery } from "../../../../../lib/queries/facility";
import { LeaveRequestDetailModal } from "./components/LeaveRequestDetailModal";
import { LeaveRequestStatCards } from "./components/LeaveRequestStatCards";
import { NewLeaveRequestModal } from "./components/NewLeaveRequestModal";
import { useLeaveRequestColumns } from "./components/useLeaveRequestColumns";
import { AnnualLeaveBalancesCard } from "./components/AnnualLeaveBalancesCard";
import { AdminShiftSwapsTab } from "./components/AdminShiftSwapsTab";
import { AdminOpenClaimsTab } from "./components/AdminOpenClaimsTab";
import {
  LEAVE_TYPE_OPTIONS,
  countLeaveRequestStatuses,
  exportLeaveRequestsCsv,
  normalizeLeaveStatus,
} from "./components/leaveRequestExport.util";
import { resolveStaffLocation } from "../rota/components/rotaDataUtils";

export function LeaveRequestManagementClient(): React.JSX.Element {
  const { toast } = useToast();
  const { data: requestsData = [], isLoading } = useGetLeaveRequestsQuery();
  const { data: swapsData = [] } = useGetShiftSwapsQuery();
  const { data: openOffersData = [] } = useGetOpenShiftOffersQuery();
  const { data: shiftsData = [] } = useGetShiftsQuery();
  const { data: staffData = [] } = useGetStaffQuery();
  const { data: properties = [] } = useGetPropertiesQuery();
  const updateStatusMutation = useUpdateLeaveRequestStatusMutation();

  const requests = useMemo(
    () => (Array.isArray(requestsData) ? requestsData : []),
    [requestsData],
  );
  const shifts = useMemo(
    () => (Array.isArray(shiftsData) ? shiftsData : []),
    [shiftsData],
  );
  const staffList = useMemo(
    () => (Array.isArray(staffData) ? staffData : []),
    [staffData],
  );

  const [sectionTab, setSectionTab] = useState<"leave" | "swaps" | "claims">(
    "leave",
  );
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] =
    useState<LeaveRequestItem | null>(null);
  const [activeTab, setActiveTab] = useState<string>("Pending");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("All");
  const [propertyFilter, setPropertyFilter] = useState<string>("all");

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      const normalized = normalizeLeaveStatus(r.status);
      if (activeTab !== "all" && normalized !== activeTab) return false;
      if (typeFilter !== "All" && r.type !== typeFilter) return false;
      if (propertyFilter !== "all") {
        const staffProp = staffList.find(
          (s) => s.id === (r.staffId || r.staff?.id),
        );
        const loc = staffProp
          ? resolveStaffLocation(staffProp, [], properties)
          : null;
        if (!loc?.propertyId || loc.propertyId !== propertyFilter) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          (r.staff?.fullName?.toLowerCase() ?? "").includes(q) ||
          (r.staff?.role?.name?.toLowerCase() ?? "").includes(q) ||
          r.type.toLowerCase().includes(q) ||
          (r.reason?.toLowerCase() ?? "").includes(q) ||
          `lv-${r.id.slice(0, 4)}`.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [requests, activeTab, typeFilter, propertyFilter, search, staffList, properties]);

  const counts = useMemo(() => countLeaveRequestStatuses(requests), [requests]);

  const pendingSwapsCount = swapsData.filter(
    (s) => s.status === "PendingManager" || s.status === "PendingPeer",
  ).length;
  const pendingClaimsCount = openOffersData.filter(
    (o) => o.status === "Claimed",
  ).length;

  const handleUpdateStatus = async (
    id: string,
    status: "Approved" | "Declined",
    adminNotes?: string,
  ) => {
    try {
      await updateStatusMutation.mutateAsync({
        id,
        data: { status, adminNotes: adminNotes ?? null },
      });
      toast({
        title: `Request ${status}`,
        description: `Leave request marked as ${status.toLowerCase()}.`,
      });
    } catch (err: unknown) {
      toast({
        variant: "destructive",
        title: "Action failed",
        description:
          err instanceof Error ? err.message : "Failed to update request status",
      });
    }
  };

  const columns = useLeaveRequestColumns({
    shifts,
    onApprove: (id) => handleUpdateStatus(id, "Approved"),
    onDecline: (id) => handleUpdateStatus(id, "Declined"),
    onReview: (req) => setSelectedRequest(req),
    isUpdating: updateStatusMutation.isPending,
  });

  const handleExportLeaveCsv = () => exportLeaveRequestsCsv(filteredRequests);

  return (
    <div className="space-y-6 pb-12 font-sans">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <Text as="h1" size="2xl" weight="semibold" className="text-slate-900">
            Leave, Swaps &amp; Open Shift Claims
          </Text>
          <Text variant="muted" size="md" className="mt-0.5">
            Review unified leave requests, peer shift swaps, cover requests, and
            bank/internal open shift claims.
          </Text>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {sectionTab === "leave" && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportLeaveCsv}
                className="h-9 px-3 rounded-xl gap-1.5"
              >
                <Download className="size-3.5" /> Export
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setIsNewModalOpen(true)}
                className="rounded-xl h-9 px-3.5 gap-1.5"
              >
                <Plus className="size-3.5" /> New Request
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={sectionTab === "leave" ? "primary" : "outline"}
          onClick={() => setSectionTab("leave")}
          className="rounded-xl"
        >
          Leave Requests ({counts.pending} pending)
        </Button>
        <Button
          type="button"
          size="sm"
          variant={sectionTab === "swaps" ? "primary" : "outline"}
          onClick={() => setSectionTab("swaps")}
          className="rounded-xl"
        >
          Shift Swaps &amp; Cover ({pendingSwapsCount} pending)
        </Button>
        <Button
          type="button"
          size="sm"
          variant={sectionTab === "claims" ? "primary" : "outline"}
          onClick={() => setSectionTab("claims")}
          className="rounded-xl"
        >
          Open Shift Claims ({pendingClaimsCount} claimed)
        </Button>
      </div>

      {sectionTab === "swaps" && <AdminShiftSwapsTab />}
      {sectionTab === "claims" && <AdminOpenClaimsTab />}

      {sectionTab === "leave" && (
        <>
          <LeaveRequestStatCards requests={requests} shifts={shifts} />

          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 justify-between">
            <div className="relative flex-1 min-w-60 [&_[data-slot=input-error]]:hidden">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 size-4 pointer-events-none z-10" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by staff name, type or reference (LV-...)"
                className="w-full h-10 pl-10 pr-4 bg-white border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-40 h-10 bg-white rounded-xl">
                  <SelectValue placeholder="All Leave Types" />
                </SelectTrigger>
                <SelectContent className="bg-white">
                  <SelectItem value="All">All Leave Types</SelectItem>
                  {LEAVE_TYPE_OPTIONS.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={propertyFilter} onValueChange={setPropertyFilter}>
                <SelectTrigger className="w-44 h-10 bg-white rounded-xl">
                  <SelectValue placeholder="All Properties" />
                </SelectTrigger>
                <SelectContent className="bg-white">
                  <SelectItem value="all">All Properties</SelectItem>
                  {properties.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={activeTab} onValueChange={setActiveTab}>
                <SelectTrigger className="w-44 h-10 bg-white rounded-xl">
                  <SelectValue placeholder="Filter Status" />
                </SelectTrigger>
                <SelectContent className="bg-white">
                  <SelectItem value="Pending">Pending ({counts.pending})</SelectItem>
                  <SelectItem value="Approved">Approved ({counts.approved})</SelectItem>
                  <SelectItem value="Declined">Declined / Rejected ({counts.declined})</SelectItem>
                  <SelectItem value="Cancelled">Cancelled ({counts.cancelled})</SelectItem>
                  <SelectItem value="all">All Requests ({counts.all})</SelectItem>
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setTypeFilter("All");
                  setPropertyFilter("all");
                  setActiveTab("all");
                }}
                className="h-10 px-2.5 rounded-xl gap-1"
              >
                <RotateCcw className="size-3.5" /> Reset
              </Button>
            </div>
          </div>

          <div className="w-full bg-surface-card-grey rounded-2xl p-5 lg:p-6">
            <div className="flex items-center justify-between pb-4 border-b border-border-secondary/50 mb-4">
              <Text size="base" weight="semibold" className="text-slate-900">
                Leave Requests ({filteredRequests.length} of {requests.length})
              </Text>
            </div>
            <DataTable<LeaveRequestItem>
              columns={columns}
              data={filteredRequests}
              isLoading={isLoading}
              onRowClick={(req) => setSelectedRequest(req)}
              emptyTitle="No leave requests found"
              emptyDescription="No leave requests match your active search or status filter."
            />
          </div>

          <AnnualLeaveBalancesCard staffList={staffList} requests={requests} />
        </>
      )}

      <NewLeaveRequestModal
        open={isNewModalOpen}
        onOpenChange={setIsNewModalOpen}
        staffList={staffList}
      />

      <LeaveRequestDetailModal
        request={selectedRequest}
        shifts={shifts}
        onClose={() => setSelectedRequest(null)}
        onUpdateStatus={handleUpdateStatus}
        isSubmitting={updateStatusMutation.isPending}
      />
    </div>
  );
}
