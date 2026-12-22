import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ASSIGN_SHIFT_SLOT,
  GET_OPEN_SHIFT_OFFERS,
  GET_SAFE_STAFFING_GAPS,
  GET_SHIFTS,
  PRECHECK_SHIFT_COMPLIANCE,
  REOPEN_SHIFT_SLOT,
  UNASSIGN_SHIFT_SLOT,
} from "@repo/endpoints";
import type { AssignShiftSlotDTO, CompliancePrecheckDTO } from "@repo/schema";
import { makeAPICall } from "../../api";
import type {
  ComplianceEvaluationResult,
  ShiftRoleSlotItem,
} from "../../types/rota";

export function useAssignShiftSlotMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      slotId,
      data,
    }: {
      slotId: string;
      data: AssignShiftSlotDTO;
    }) =>
      makeAPICall<ShiftRoleSlotItem>(
        ASSIGN_SHIFT_SLOT,
        data as unknown as Record<string, unknown>,
        {},
        { slotId },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
      queryClient.invalidateQueries({ queryKey: [GET_OPEN_SHIFT_OFFERS] });
    },
  });
}

export function useUnassignShiftSlotMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (slotId: string) =>
      makeAPICall<ShiftRoleSlotItem>(UNASSIGN_SHIFT_SLOT, {}, {}, { slotId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
    },
  });
}

export function useReopenShiftSlotMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (slotId: string) =>
      makeAPICall<ShiftRoleSlotItem>(REOPEN_SHIFT_SLOT, {}, {}, { slotId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
      queryClient.invalidateQueries({ queryKey: [GET_OPEN_SHIFT_OFFERS] });
    },
  });
}

export function usePrecheckShiftComplianceMutation() {
  return useMutation({
    mutationFn: (payload: CompliancePrecheckDTO) =>
      makeAPICall<ComplianceEvaluationResult>(
        PRECHECK_SHIFT_COMPLIANCE,
        payload as unknown as Record<string, unknown>,
      ),
  });
}
