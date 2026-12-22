import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  APPLY_ROTA_PATTERN,
  CREATE_ROTA_PATTERN,
  DELETE_ROTA_PATTERN,
  GET_ROTA_PATTERNS,
  GET_SAFE_STAFFING_GAPS,
  GET_SHIFTS,
  PREVIEW_ROTA_PATTERN,
  UPDATE_ROTA_PATTERN,
} from "@repo/endpoints";
import type {
  CreateRotaPatternDTO,
  PreviewApplyRotaPatternDTO,
  UpdateRotaPatternDTO,
} from "@repo/schema";
import { makeAPICall } from "../../api";
import type {
  RotaPatternApplyResponse,
  RotaPatternItem,
  RotaPatternPreviewResponse,
} from "../../types/rota";

export function useGetRotaPatternsQuery(
  params: { branchId?: string } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;

  return useQuery<RotaPatternItem[]>({
    queryKey: [GET_ROTA_PATTERNS, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<RotaPatternItem[]>(
        GET_ROTA_PATTERNS,
        {},
        cleanParams,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function useCreateRotaPatternMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateRotaPatternDTO) =>
      makeAPICall<RotaPatternItem>(
        CREATE_ROTA_PATTERN,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ROTA_PATTERNS] });
    },
  });
}

export function useUpdateRotaPatternMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateRotaPatternDTO }) =>
      makeAPICall<RotaPatternItem>(
        UPDATE_ROTA_PATTERN,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ROTA_PATTERNS] });
    },
  });
}

export function useDeleteRotaPatternMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      makeAPICall<void>(DELETE_ROTA_PATTERN, {}, {}, { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ROTA_PATTERNS] });
    },
  });
}

export function usePreviewRotaPatternMutation() {
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: PreviewApplyRotaPatternDTO;
    }) =>
      makeAPICall<RotaPatternPreviewResponse>(
        PREVIEW_ROTA_PATTERN,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
  });
}

export function useApplyRotaPatternMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: PreviewApplyRotaPatternDTO;
    }) =>
      makeAPICall<RotaPatternApplyResponse>(
        APPLY_ROTA_PATTERN,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}
