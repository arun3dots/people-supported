import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CREATE_SAFE_STAFFING_RULE,
  DELETE_SAFE_STAFFING_RULE,
  GET_SAFE_STAFFING_GAPS,
  GET_SAFE_STAFFING_RULES,
  UPDATE_SAFE_STAFFING_RULE,
} from "@repo/endpoints";
import type {
  CreateSafeStaffingRuleDTO,
  UpdateSafeStaffingRuleDTO,
} from "@repo/schema";
import { makeAPICall } from "../../api";
import type {
  SafeStaffingEvaluationResult,
  SafeStaffingRuleItem,
} from "../../types/rota";

export function useGetSafeStaffingRulesQuery(
  params: { branchId?: string; wingId?: string } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.wingId) cleanParams.wingId = params.wingId;

  return useQuery<SafeStaffingRuleItem[]>({
    queryKey: [GET_SAFE_STAFFING_RULES, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<SafeStaffingRuleItem[]>(
        GET_SAFE_STAFFING_RULES,
        {},
        cleanParams,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function useCreateSafeStaffingRuleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateSafeStaffingRuleDTO) =>
      makeAPICall<SafeStaffingRuleItem>(
        CREATE_SAFE_STAFFING_RULE,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_RULES] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}

export function useUpdateSafeStaffingRuleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: UpdateSafeStaffingRuleDTO;
    }) =>
      makeAPICall<SafeStaffingRuleItem>(
        UPDATE_SAFE_STAFFING_RULE,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_RULES] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}

export function useDeleteSafeStaffingRuleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      makeAPICall<void>(DELETE_SAFE_STAFFING_RULE, {}, {}, { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_RULES] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}

export function useGetSafeStaffingGapsQuery(
  params: {
    branchId?: string;
    from: string;
    to: string;
    includeDrafts?: boolean;
  },
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string | boolean> = {
    from: params.from,
    to: params.to,
  };
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.includeDrafts !== undefined) {
    cleanParams.includeDrafts = params.includeDrafts;
  }

  return useQuery<SafeStaffingEvaluationResult>({
    queryKey: [GET_SAFE_STAFFING_GAPS, cleanParams],
    queryFn: () =>
      makeAPICall<SafeStaffingEvaluationResult>(
        GET_SAFE_STAFFING_GAPS,
        {},
        cleanParams,
      ),
    enabled: Boolean(params.from && params.to) && (options?.enabled ?? true),
  });
}
