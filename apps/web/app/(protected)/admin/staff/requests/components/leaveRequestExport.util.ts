import type { LeaveRequestItem } from "../../../../../../lib/queries/shifts";
import { triggerCsvDownload } from "../../../../../../lib/queries/reports";

export const LEAVE_TYPE_OPTIONS = [
  "Annual Leave",
  "Sick Leave",
  "Compassionate",
  "Training",
  "TOIL",
  "Unpaid",
] as const;

export function normalizeLeaveStatus(status: string): string {
  return status === "Rejected" ? "Declined" : status;
}

export function countLeaveRequestStatuses(requests: LeaveRequestItem[]) {
  return {
    pending: requests.filter((r) => normalizeLeaveStatus(r.status) === "Pending")
      .length,
    approved: requests.filter(
      (r) => normalizeLeaveStatus(r.status) === "Approved",
    ).length,
    declined: requests.filter(
      (r) => normalizeLeaveStatus(r.status) === "Declined",
    ).length,
    cancelled: requests.filter(
      (r) => normalizeLeaveStatus(r.status) === "Cancelled",
    ).length,
    all: requests.length,
  };
}

export function exportLeaveRequestsCsv(requests: LeaveRequestItem[]): void {
  const esc = (v: string | null | undefined) =>
    `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [
    ["Staff", "Role", "Type", "Start", "End", "Status", "Reason"].join(","),
    ...requests.map((r) =>
      [
        r.staff?.fullName || "Staff",
        r.staff?.role?.name || "",
        r.type,
        String(r.startDate ?? "").slice(0, 10),
        String(r.endDate ?? "").slice(0, 10),
        normalizeLeaveStatus(r.status),
        r.reason || "",
      ]
        .map(esc)
        .join(","),
    ),
  ];
  triggerCsvDownload(
    `leave-requests-${new Date().toISOString().slice(0, 10)}.csv`,
    rows.join("\n"),
  );
}
