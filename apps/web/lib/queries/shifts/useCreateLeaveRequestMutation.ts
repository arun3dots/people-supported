import {
  useMutation,
  useQueryClient,
  UseMutationOptions,
} from "@tanstack/react-query";
import {
  CREATE_LEAVE_REQUEST,
  GET_LEAVE_REQUESTS,
  GET_SHIFT_REQUESTS,
  GET_STAFF,
} from "@repo/endpoints";
import type { CreateUnifiedLeaveRequestDTO } from "@repo/schema";
import { makeAPICall } from "../../api";
import type { LeaveRequestItem } from "./useGetLeaveRequestsQuery";

export function useCreateLeaveRequestMutation(
  options?: UseMutationOptions<
    LeaveRequestItem,
    Error,
    CreateUnifiedLeaveRequestDTO
  >,
) {
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: async (payload: CreateUnifiedLeaveRequestDTO) => {
      return await makeAPICall<LeaveRequestItem>(
        CREATE_LEAVE_REQUEST,
        payload as unknown as Record<string, unknown>,
      );
    },
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: [GET_LEAVE_REQUESTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_REQUESTS] });
      queryClient.invalidateQueries({ queryKey: [GET_STAFF] });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}
