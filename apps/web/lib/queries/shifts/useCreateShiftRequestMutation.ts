import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CREATE_SHIFT_REQUEST,
  GET_LEAVE_REQUESTS,
  GET_SHIFT_REQUESTS,
  GET_SHIFT_SWAPS,
  GET_STAFF,
} from "@repo/endpoints";
import type { CreateShiftRequestDTO } from "@repo/schema";
import { makeAPICall } from "../../api";

export function useCreateShiftRequestMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateShiftRequestDTO) => {
      return await makeAPICall(
        CREATE_SHIFT_REQUEST,
        data as unknown as Record<string, unknown>,
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_REQUESTS] });
      queryClient.invalidateQueries({ queryKey: [GET_LEAVE_REQUESTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFT_SWAPS] });
      queryClient.invalidateQueries({ queryKey: [GET_STAFF] });
    },
  });
}
