import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GET_ROTA_PERIODS,
  GET_SAFE_STAFFING_GAPS,
  GET_SHIFTS,
  LOCK_ROTA_PERIOD,
  PUBLISH_ROTA_PERIOD,
  UNLOCK_ROTA_PERIOD,
} from "@repo/endpoints";
import type {
  LockRotaPeriodDTO,
  PublishRotaPeriodDTO,
  UnlockRotaPeriodDTO,
} from "@repo/schema";
import { makeAPICall } from "../../api";
import type {
  PublishRotaPeriodResponse,
  RotaPeriodItem,
} from "../../types/rota";

export function useGetRotaPeriodsQuery(
  params: { branchId?: string; from?: string; to?: string } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.from) cleanParams.from = params.from;
  if (params.to) cleanParams.to = params.to;

  return useQuery<RotaPeriodItem[]>({
    queryKey: [GET_ROTA_PERIODS, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<RotaPeriodItem[]>(
        GET_ROTA_PERIODS,
        {},
        cleanParams,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function usePublishRotaPeriodMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: PublishRotaPeriodDTO) =>
      makeAPICall<PublishRotaPeriodResponse>(
        PUBLISH_ROTA_PERIOD,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ROTA_PERIODS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}

export function useLockRotaPeriodMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: LockRotaPeriodDTO) =>
      makeAPICall<RotaPeriodItem>(
        LOCK_ROTA_PERIOD,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ROTA_PERIODS] });
    },
  });
}

export function useUnlockRotaPeriodMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UnlockRotaPeriodDTO) =>
      makeAPICall<RotaPeriodItem>(
        UNLOCK_ROTA_PERIOD,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ROTA_PERIODS] });
    },
  });
}
