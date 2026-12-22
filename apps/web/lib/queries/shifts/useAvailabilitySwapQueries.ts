import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BULK_UPSERT_STAFF_AVAILABILITY,
  CANCEL_SHIFT_SWAP,
  CREATE_SHIFT_SWAP,
  CREATE_STAFF_AVAILABILITY,
  DELETE_STAFF_AVAILABILITY,
  GET_MY_SHIFTS,
  GET_SAFE_STAFFING_GAPS,
  GET_SHIFT_SWAPS,
  GET_SHIFTS,
  GET_STAFF_AVAILABILITY,
  RESPOND_SHIFT_SWAP_PEER,
  REVIEW_SHIFT_SWAP_MANAGER,
} from "@repo/endpoints";
import type {
  BulkUpsertStaffAvailabilityDTO,
  CreateShiftSwapRequestDTO,
  CreateStaffAvailabilityDTO,
  RespondShiftSwapPeerDTO,
  ReviewShiftSwapManagerDTO,
} from "@repo/schema";
import { makeAPICall } from "../../api";
import type {
  ShiftSwapRequestItem,
  StaffAvailabilityItem,
} from "../../types/rota";

export function useGetStaffAvailabilityQuery(
  params: { branchId?: string; userId?: string } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.userId) cleanParams.userId = params.userId;

  return useQuery<StaffAvailabilityItem[]>({
    queryKey: [GET_STAFF_AVAILABILITY, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<StaffAvailabilityItem[]>(
        GET_STAFF_AVAILABILITY,
        {},
        cleanParams,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function useCreateStaffAvailabilityMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateStaffAvailabilityDTO) =>
      makeAPICall<StaffAvailabilityItem>(
        CREATE_STAFF_AVAILABILITY,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_STAFF_AVAILABILITY] });
    },
  });
}

export function useBulkUpsertStaffAvailabilityMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: BulkUpsertStaffAvailabilityDTO) =>
      makeAPICall<StaffAvailabilityItem[]>(
        BULK_UPSERT_STAFF_AVAILABILITY,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_STAFF_AVAILABILITY] });
    },
  });
}

export function useDeleteStaffAvailabilityMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      makeAPICall<void>(DELETE_STAFF_AVAILABILITY, {}, {}, { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_STAFF_AVAILABILITY] });
    },
  });
}

export function useGetShiftSwapsQuery(
  params: { branchId?: string; status?: string } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.status) cleanParams.status = params.status;

  return useQuery<ShiftSwapRequestItem[]>({
    queryKey: [GET_SHIFT_SWAPS, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<ShiftSwapRequestItem[]>(
        GET_SHIFT_SWAPS,
        {},
        cleanParams,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function useCreateShiftSwapMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateShiftSwapRequestDTO) =>
      makeAPICall<ShiftSwapRequestItem>(
        CREATE_SHIFT_SWAP,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_SWAPS] });
    },
  });
}

export function useRespondShiftSwapPeerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: RespondShiftSwapPeerDTO;
    }) =>
      makeAPICall<ShiftSwapRequestItem>(
        RESPOND_SHIFT_SWAP_PEER,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_SWAPS] });
    },
  });
}

export function useReviewShiftSwapManagerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: ReviewShiftSwapManagerDTO;
    }) =>
      makeAPICall<ShiftSwapRequestItem>(
        REVIEW_SHIFT_SWAP_MANAGER,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_SWAPS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_MY_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}

export function useCancelShiftSwapMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      makeAPICall<ShiftSwapRequestItem>(CANCEL_SHIFT_SWAP, {}, {}, { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_SWAPS] });
    },
  });
}
