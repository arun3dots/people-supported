import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  GET_LEAVE_REQUESTS,
  GET_SHIFT_REQUESTS,
  GET_SHIFT_SWAPS,
  GET_SHIFTS,
  GET_STAFF,
  UPDATE_SHIFT_REQUEST_STATUS,
} from "@repo/endpoints";
import { makeAPICall } from "../../api";

export function useUpdateShiftRequestStatusMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      status,
      adminNotes,
    }: {
      id: string;
      status: string;
      adminNotes?: string | null;
    }) => {
      return await makeAPICall(
        UPDATE_SHIFT_REQUEST_STATUS,
        { status, adminNotes },
        {},
        { id },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_REQUESTS] });
      queryClient.invalidateQueries({ queryKey: [GET_LEAVE_REQUESTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_SWAPS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_STAFF] });
    },
  });
}
