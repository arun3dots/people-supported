import { useQuery, UseQueryOptions } from "@tanstack/react-query";
import { GET_LEAVE_REQUESTS } from "@repo/endpoints";
import { makeAPICall } from "../../api";

export interface LeaveRequestItem {
  id: string;
  tenantId: string;
  branchId?: string | null;
  staffId: string;
  type:
    | "Annual Leave"
    | "Sick Leave"
    | "Compassionate"
    | "Training"
    | "TOIL"
    | "Unpaid";
  startDate: string;
  endDate: string;
  isPartialDay?: boolean;
  startTime?: string | null;
  endTime?: string | null;
  reason?: string | null;
  status: "Pending" | "Approved" | "Declined" | "Cancelled";
  adminNotes?: string | null;
  createdAt: string;
  updatedAt: string;
  staff?: {
    id: string;
    fullName: string;
    email: string;
    role?: { name: string } | null;
    profile?: {
      profilePhotoUrl?: string | null;
      phoneNumber?: string | null;
    } | null;
  } | null;
}

export function useGetLeaveRequestsQuery(
  paramsOrOptions?:
    | { branchId?: string; status?: string; staffId?: string }
    | Omit<UseQueryOptions<LeaveRequestItem[], Error>, "queryKey" | "queryFn">,
  extraOptions?: Omit<
    UseQueryOptions<LeaveRequestItem[], Error>,
    "queryKey" | "queryFn"
  >,
) {
  const isParams =
    paramsOrOptions != null &&
    ("branchId" in paramsOrOptions ||
      "status" in paramsOrOptions ||
      "staffId" in paramsOrOptions);

  const cleanParams: Record<string, string> = {};
  if (isParams) {
    const p = paramsOrOptions as {
      branchId?: string;
      status?: string;
      staffId?: string;
    };
    if (p.branchId) cleanParams.branchId = p.branchId;
    if (p.status) cleanParams.status = p.status;
    if (p.staffId) cleanParams.staffId = p.staffId;
  }

  const options = isParams
    ? extraOptions
    : (paramsOrOptions as
        | Omit<
            UseQueryOptions<LeaveRequestItem[], Error>,
            "queryKey" | "queryFn"
          >
        | undefined);

  return useQuery<LeaveRequestItem[], Error>({
    queryKey: [GET_LEAVE_REQUESTS, cleanParams],
    queryFn: async () => {
      const response = await makeAPICall<LeaveRequestItem[]>(
        GET_LEAVE_REQUESTS,
        {},
        cleanParams,
      );
      return Array.isArray(response) ? response : [];
    },
    ...options,
  });
}
