import {
  useMutation,
  useQueryClient,
  UseMutationOptions,
} from "@tanstack/react-query";
import {
  GET_MY_SHIFTS,
  GET_MY_TASKS,
  GET_RESIDENTS,
  GET_SAFE_STAFFING_GAPS,
  GET_SHIFTS,
  GET_SL_RECONCILIATION,
  UPDATE_SHIFT,
} from "@repo/endpoints";
import type { UpdateShiftDTO } from "@repo/schema";
import { makeAPICall } from "../../api";
import type { Shift } from "../../types/shifts";

export function useUpdateShiftMutation(
  options?: UseMutationOptions<Shift, Error, UpdateShiftDTO & { id: string }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: async ({
      id,
      ...payload
    }: UpdateShiftDTO & { id: string }) => {
      return await makeAPICall<Shift>(
        UPDATE_SHIFT,
        payload as unknown as Record<string, unknown>,
        {},
        { id },
      );
    },
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_MY_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_MY_TASKS] });
      queryClient.invalidateQueries({ queryKey: [GET_RESIDENTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
      queryClient.invalidateQueries({ queryKey: [GET_SL_RECONCILIATION] });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}
