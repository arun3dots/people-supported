import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  CREATE_MANAGED_STAFF,
  GET_MANAGED_STAFF,
  GET_STAFF,
  MANAGED_STAFF_ACTION,
} from "@repo/endpoints";
import type {
  CreateManagedAccountDTO,
  ManagedAccountActionDTO,
  ManagedAccountDirectoryDTO,
  ManagedAccountStatusDTO,
} from "@repo/schema";
import { makeAPICall } from "../../api";

export function useGetManagedStaffQuery(enabled: boolean) {
  return useQuery({
    queryKey: [GET_MANAGED_STAFF],
    enabled,
    queryFn: () => makeAPICall<ManagedAccountDirectoryDTO>(GET_MANAGED_STAFF),
    refetchInterval: (query) =>
      query.state.data?.accounts.some(
        (account) => account.active && account.phase !== "Activated",
      )
        ? 15_000
        : false,
  });
}

export function useCreateManagedStaffMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: CreateManagedAccountDTO) =>
      makeAPICall<ManagedAccountStatusDTO>(CREATE_MANAGED_STAFF, dto),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [GET_MANAGED_STAFF] }),
        queryClient.invalidateQueries({ queryKey: [GET_STAFF] }),
        queryClient.invalidateQueries({ queryKey: ["access-console"] }),
      ]);
    },
  });
}

export function useManagedStaffActionMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      userId,
      action,
    }: {
      userId: string;
      action: ManagedAccountActionDTO["action"];
    }) =>
      makeAPICall<ManagedAccountStatusDTO>(
        MANAGED_STAFF_ACTION,
        { action },
        {},
        { userId },
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [GET_MANAGED_STAFF] }),
        queryClient.invalidateQueries({ queryKey: [GET_STAFF] }),
        queryClient.invalidateQueries({ queryKey: ["access-console"] }),
      ]);
    },
  });
}
