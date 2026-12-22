import {
  useMutation,
  useQueryClient,
  UseMutationOptions,
} from "@tanstack/react-query";
import {
  GET_LEAVE_REQUESTS,
  GET_SAFE_STAFFING_GAPS,
  GET_SHIFT_REQUESTS,
  GET_SHIFTS,
  GET_STAFF,
  UPDATE_LEAVE_REQUEST_STATUS,
} from "@repo/endpoints";
import type { UpdateUnifiedLeaveStatusDTO } from "@repo/schema";
import { makeAPICall } from "../../api";
import type { LeaveRequestItem } from "./useGetLeaveRequestsQuery";

export function useUpdateLeaveRequestStatusMutation(
  options?: UseMutationOptions<
    LeaveRequestItem,
    Error,
    { id: string; data: UpdateUnifiedLeaveStatusDTO }
  >,
) {
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: UpdateUnifiedLeaveStatusDTO;
    }) => {
      return await makeAPICall<LeaveRequestItem>(
        UPDATE_LEAVE_REQUEST_STATUS,
        data as unknown as Record<string, unknown>,
        {},
        { id },
      );
    },
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: [GET_LEAVE_REQUESTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_REQUESTS] });
      queryClient.invalidateQueries({ queryKey: [GET_STAFF] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SAFE_STAFFING_GAPS] });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}
