import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CREATE_COMMISSIONED_BUDGET,
  DELETE_COMMISSIONED_BUDGET,
  EXPORT_SL_RECONCILIATION,
  GET_COMMISSIONED_BUDGETS,
  GET_SL_RECONCILIATION,
  UPDATE_COMMISSIONED_BUDGET,
} from "@repo/endpoints";
import type {
  CreateCommissionedHoursBudgetDTO,
  UpdateCommissionedHoursBudgetDTO,
} from "@repo/schema";
import { makeAPICall } from "../../api";
import { triggerCsvDownload } from "../reports/useReports";
import type {
  CommissionedHoursBudgetItem,
  SlReconciliationResult,
} from "../../types/rota";

export function useGetCommissionedBudgetsQuery(
  params: { branchId?: string; schemeId?: string; residentId?: string } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.schemeId) cleanParams.schemeId = params.schemeId;
  if (params.residentId) cleanParams.residentId = params.residentId;

  return useQuery<CommissionedHoursBudgetItem[]>({
    queryKey: [GET_COMMISSIONED_BUDGETS, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<CommissionedHoursBudgetItem[]>(
        GET_COMMISSIONED_BUDGETS,
        {},
        cleanParams,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function useCreateCommissionedBudgetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateCommissionedHoursBudgetDTO) =>
      makeAPICall<CommissionedHoursBudgetItem>(
        CREATE_COMMISSIONED_BUDGET,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_COMMISSIONED_BUDGETS] });
      queryClient.invalidateQueries({ queryKey: [GET_SL_RECONCILIATION] });
    },
  });
}

export function useUpdateCommissionedBudgetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: UpdateCommissionedHoursBudgetDTO;
    }) =>
      makeAPICall<CommissionedHoursBudgetItem>(
        UPDATE_COMMISSIONED_BUDGET,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_COMMISSIONED_BUDGETS] });
      queryClient.invalidateQueries({ queryKey: [GET_SL_RECONCILIATION] });
    },
  });
}

export function useDeleteCommissionedBudgetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      makeAPICall<void>(DELETE_COMMISSIONED_BUDGET, {}, {}, { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_COMMISSIONED_BUDGETS] });
      queryClient.invalidateQueries({ queryKey: [GET_SL_RECONCILIATION] });
    },
  });
}

export function useGetSlReconciliationQuery(
  params: {
    branchId?: string;
    from: string;
    to: string;
    schemeId?: string;
    residentId?: string;
  },
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {
    from: params.from,
    to: params.to,
  };
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.schemeId) cleanParams.schemeId = params.schemeId;
  if (params.residentId) cleanParams.residentId = params.residentId;

  return useQuery<SlReconciliationResult>({
    queryKey: [GET_SL_RECONCILIATION, cleanParams],
    queryFn: () =>
      makeAPICall<SlReconciliationResult>(
        GET_SL_RECONCILIATION,
        {},
        cleanParams,
      ),
    enabled: Boolean(params.from && params.to) && (options?.enabled ?? true),
  });
}

export function useExportSlReconciliationMutation() {
  return useMutation({
    mutationFn: async (params: {
      branchId?: string;
      from: string;
      to: string;
      schemeId?: string;
      residentId?: string;
    }) => {
      const cleanParams: Record<string, string> = {
        from: params.from,
        to: params.to,
        format: "csv",
      };
      if (params.branchId) cleanParams.branchId = params.branchId;
      if (params.schemeId) cleanParams.schemeId = params.schemeId;
      if (params.residentId) cleanParams.residentId = params.residentId;

      const csvContent = await makeAPICall<string>(
        EXPORT_SL_RECONCILIATION,
        {},
        cleanParams,
      );
      const filename = `sl-reconciliation-${params.from}-to-${params.to}.csv`;
      if (typeof csvContent === "string" && csvContent.length > 0) {
        triggerCsvDownload(filename, csvContent);
      }
      return { filename, content: csvContent };
    },
  });
}
