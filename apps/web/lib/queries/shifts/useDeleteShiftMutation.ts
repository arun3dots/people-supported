import {
  useMutation,
  useQueryClient,
  UseMutationOptions,
} from "@tanstack/react-query";
import {
  DELETE_SHIFT,
  GET_MY_SHIFTS,
  GET_SAFE_STAFFING_GAPS,
  GET_SHIFTS,
  GET_SL_RECONCILIATION,
} from "@repo/endpoints";
import { makeAPICall } from "../../api";

export function useDeleteShiftMutation(
  options?: UseMutationOptions<void, Error, string>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: async (id: string) => {
      return await makeAPICall<void>(DELETE_SHIFT, undefined, {}, { id });
    },
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_MY_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
      queryClient.invalidateQueries({ queryKey: [GET_SL_RECONCILIATION] });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}
