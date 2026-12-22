import {
  useMutation,
  useQueryClient,
  UseMutationOptions,
} from "@tanstack/react-query";
import {
  CREATE_SHIFT,
  GET_MY_SHIFTS,
  GET_MY_TASKS,
  GET_SAFE_STAFFING_GAPS,
  GET_SHIFTS,
  GET_SL_RECONCILIATION,
} from "@repo/endpoints";
import type { CreateShiftDTO } from "@repo/schema";
import { makeAPICall } from "../../api";
import type { Shift } from "../../types/shifts";

export function useCreateShiftMutation(
  options?: UseMutationOptions<Shift, Error, CreateShiftDTO>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: async (payload: CreateShiftDTO) => {
      return await makeAPICall<Shift>(
        CREATE_SHIFT,
        payload as unknown as Record<string, unknown>,
      );
    },
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_MY_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_MY_TASKS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
      queryClient.invalidateQueries({ queryKey: [GET_SL_RECONCILIATION] });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}
