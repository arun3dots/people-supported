import { useQuery, UseQueryOptions } from "@tanstack/react-query";
import { makeAPICall } from "../../api";
import { GET_SHIFTS } from "@repo/endpoints";
import { Shift } from "../../types/shifts";

export interface GetShiftsQueryParams {
  from?: string;
  to?: string;
  wingId?: string;
  unitId?: string;
  branchId?: string;
  schemeId?: string;
}

export function useGetShiftsQuery(
  params: GetShiftsQueryParams = {},
  options?: Partial<UseQueryOptions<Shift[]>>,
) {
  const cleanParams: Record<string, string> = {};
  if (params.from) cleanParams.from = params.from;
  if (params.to) cleanParams.to = params.to;
  if (params.wingId) cleanParams.wingId = params.wingId;
  if (params.unitId) cleanParams.unitId = params.unitId;
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.schemeId) cleanParams.schemeId = params.schemeId;

  return useQuery({
    queryKey: [GET_SHIFTS, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<Shift[]>(GET_SHIFTS, {}, cleanParams);
      return Array.isArray(data) ? data : [];
    },
    ...options,
  });
}
