"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GET_USER_ORGANIZATIONS, SWITCH_ORGANIZATION } from "@repo/endpoints";
import type { UserOrganizationsResponseDTO } from "@repo/schema";
import { makeAPICall } from "../../api";
import { useAuth } from "../../context/AuthContext";

export const organizationKeys = {
  all: ["auth", "organizations"] as const,
};

export function useUserOrganizationsQuery(options?: { enabled?: boolean }) {
  return useQuery<UserOrganizationsResponseDTO>({
    queryKey: organizationKeys.all,
    queryFn: () =>
      makeAPICall<UserOrganizationsResponseDTO>(GET_USER_ORGANIZATIONS),
    staleTime: 60 * 1000,
    enabled: options?.enabled,
  });
}

export function useSwitchOrganizationMutation() {
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();

  return useMutation({
    mutationFn: (tenantId: string) =>
      makeAPICall<{
        success: boolean;
        tenantId: string;
        activeBranchId: string | null;
      }>(SWITCH_ORGANIZATION, { tenantId }),
    onSuccess: async () => {
      await refreshUser();
      queryClient.clear();
      if (typeof window !== "undefined") {
        window.location.assign("/");
      }
    },
  });
}
