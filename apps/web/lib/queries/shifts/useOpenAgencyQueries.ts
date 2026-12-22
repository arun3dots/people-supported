import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CANCEL_AGENCY_BOOKING,
  CLAIM_OPEN_SHIFT_OFFER,
  CREATE_AGENCY_BOOKING,
  CREATE_OPEN_SHIFT_OFFER,
  GET_AGENCY_BOOKINGS,
  GET_AGENCY_SUMMARY,
  GET_ELIGIBLE_OPEN_SHIFTS,
  GET_MY_SHIFTS,
  GET_OPEN_SHIFT_OFFERS,
  GET_SAFE_STAFFING_GAPS,
  GET_SHIFTS,
  REVIEW_OPEN_SHIFT_OFFER,
  UPDATE_AGENCY_BOOKING,
  WITHDRAW_OPEN_SHIFT_OFFER,
} from "@repo/endpoints";
import type {
  CancelAgencyBookingDTO,
  ClaimOpenShiftDTO,
  CreateAgencyBookingDTO,
  CreateOpenShiftOfferDTO,
  ReviewOpenShiftOfferDTO,
  UpdateAgencyBookingDTO,
} from "@repo/schema";
import { makeAPICall } from "../../api";
import type {
  AgencyBookingItem,
  AgencySummaryResponse,
  OpenShiftOfferItem,
} from "../../types/rota";

export function useGetOpenShiftOffersQuery(
  params: { branchId?: string; status?: string } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.status) cleanParams.status = params.status;

  return useQuery<OpenShiftOfferItem[]>({
    queryKey: [GET_OPEN_SHIFT_OFFERS, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<OpenShiftOfferItem[]>(
        GET_OPEN_SHIFT_OFFERS,
        {},
        cleanParams,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function useGetEligibleOpenShiftsQuery(options?: { enabled?: boolean }) {
  return useQuery<OpenShiftOfferItem[]>({
    queryKey: [GET_ELIGIBLE_OPEN_SHIFTS],
    queryFn: async () => {
      const data = await makeAPICall<OpenShiftOfferItem[]>(
        GET_ELIGIBLE_OPEN_SHIFTS,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function useCreateOpenShiftOfferMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateOpenShiftOfferDTO) =>
      makeAPICall<OpenShiftOfferItem>(
        CREATE_OPEN_SHIFT_OFFER,
        payload as unknown as Record<string, unknown>,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_OPEN_SHIFT_OFFERS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
    },
  });
}

export function useClaimOpenShiftOfferMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: ClaimOpenShiftDTO }) =>
      makeAPICall<OpenShiftOfferItem>(
        CLAIM_OPEN_SHIFT_OFFER,
        (data ?? {}) as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ELIGIBLE_OPEN_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_OPEN_SHIFT_OFFERS] });
      queryClient.invalidateQueries({ queryKey: [GET_MY_SHIFTS] });
    },
  });
}

export function useReviewOpenShiftOfferMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: ReviewOpenShiftOfferDTO;
    }) =>
      makeAPICall<OpenShiftOfferItem>(
        REVIEW_OPEN_SHIFT_OFFER,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_OPEN_SHIFT_OFFERS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}

export function useWithdrawOpenShiftOfferMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      makeAPICall<void>(WITHDRAW_OPEN_SHIFT_OFFER, {}, {}, { id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_OPEN_SHIFT_OFFERS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
    },
  });
}

export function useGetAgencyBookingsQuery(
  params: { branchId?: string; from?: string; to?: string; status?: string } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.from) cleanParams.from = params.from;
  if (params.to) cleanParams.to = params.to;
  if (params.status) cleanParams.status = params.status;

  return useQuery<AgencyBookingItem[]>({
    queryKey: [GET_AGENCY_BOOKINGS, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<AgencyBookingItem[]>(
        GET_AGENCY_BOOKINGS,
        {},
        cleanParams,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function useGetAgencySummaryQuery(
  params: { branchId?: string; from?: string; to?: string } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.from) cleanParams.from = params.from;
  if (params.to) cleanParams.to = params.to;

  return useQuery<AgencySummaryResponse>({
    queryKey: [GET_AGENCY_SUMMARY, cleanParams],
    queryFn: () =>
      makeAPICall<AgencySummaryResponse>(GET_AGENCY_SUMMARY, {}, cleanParams),
    enabled: options?.enabled,
  });
}

export function useCreateAgencyBookingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      slotId,
      data,
    }: {
      slotId: string;
      data: CreateAgencyBookingDTO;
    }) =>
      makeAPICall<AgencyBookingItem>(
        CREATE_AGENCY_BOOKING,
        data as unknown as Record<string, unknown>,
        {},
        { slotId },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_AGENCY_BOOKINGS] });
      queryClient.invalidateQueries({ queryKey: [GET_AGENCY_SUMMARY] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}

export function useUpdateAgencyBookingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: UpdateAgencyBookingDTO;
    }) =>
      makeAPICall<AgencyBookingItem>(
        UPDATE_AGENCY_BOOKING,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_AGENCY_BOOKINGS] });
      queryClient.invalidateQueries({ queryKey: [GET_AGENCY_SUMMARY] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
    },
  });
}

export function useCancelAgencyBookingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: CancelAgencyBookingDTO;
    }) =>
      makeAPICall<AgencyBookingItem>(
        CANCEL_AGENCY_BOOKING,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_AGENCY_BOOKINGS] });
      queryClient.invalidateQueries({ queryKey: [GET_AGENCY_SUMMARY] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}
