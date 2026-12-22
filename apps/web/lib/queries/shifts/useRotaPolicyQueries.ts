import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GET_ROTA_POLICY,
  GET_SAFE_STAFFING_GAPS,
  GET_WINGS,
  UPDATE_BRANCH_CARE_SETTING,
  UPDATE_ROTA_POLICY,
  UPDATE_WING_CARE_SETTING,
} from "@repo/endpoints";
import type {
  BranchCareSettingDTO,
  UpdateBranchRotaPolicyDTO,
  WingCareSettingOverrideDTO,
} from "@repo/schema";
import { makeAPICall } from "../../api";
import type { BranchRotaPolicyResponse } from "../../types/rota";

function compactParams(
  raw: Record<string, string | number | boolean | undefined>,
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  Object.entries(raw).forEach(([k, v]) => {
    if (v !== undefined && v !== "") out[k] = v;
  });
  return out;
}

export function useGetRotaPolicyQuery(
  params: { branchId?: string } = {},
  options?: { enabled?: boolean },
) {
  return useQuery<BranchRotaPolicyResponse>({
    queryKey: [GET_ROTA_POLICY, params],
    queryFn: () =>
      makeAPICall<BranchRotaPolicyResponse>(
        GET_ROTA_POLICY,
        {},
        compactParams(params),
      ),
    enabled: options?.enabled,
  });
}

export function useUpdateRotaPolicyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateBranchRotaPolicyDTO) =>
      makeAPICall<BranchRotaPolicyResponse>(
        UPDATE_ROTA_POLICY,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ROTA_POLICY] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}

export function useUpdateBranchCareSettingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: BranchCareSettingDTO) =>
      makeAPICall<BranchRotaPolicyResponse>(
        UPDATE_BRANCH_CARE_SETTING,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ROTA_POLICY] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
      queryClient.invalidateQueries({ queryKey: ["branches"] });
    },
  });
}

export function useUpdateWingCareSettingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      wingId,
      data,
    }: {
      wingId: string;
      data: WingCareSettingOverrideDTO;
    }) =>
      makeAPICall<unknown>(
        UPDATE_WING_CARE_SETTING,
        data as unknown as Record<string, unknown>,
        {},
        { id: wingId },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ROTA_POLICY] });
      queryClient.invalidateQueries({ queryKey: [GET_WINGS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}
