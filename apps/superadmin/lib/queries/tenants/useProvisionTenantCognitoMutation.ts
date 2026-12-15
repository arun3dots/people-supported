import {
  useMutation,
  useQueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query";
import { makeAPICall } from "../../api";
import { GET_TENANTS, PROVISION_TENANT_COGNITO } from "../../endpoints";

export interface ProvisionTenantCognitoResult {
  tenantId: string;
  userId: string;
  email: string;
  provisioned: boolean;
  invited: boolean;
  subject?: string;
  phase: string;
  lastError?: string;
}

export function useProvisionTenantCognitoMutation(
  options?: UseMutationOptions<ProvisionTenantCognitoResult, Error, string>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (tenantId: string) =>
      makeAPICall<ProvisionTenantCognitoResult>(
        PROVISION_TENANT_COGNITO,
        {},
        {},
        { id: tenantId },
      ),
    ...options,
    onSuccess: (...args) => {
      void queryClient.invalidateQueries({ queryKey: [GET_TENANTS] });
      options?.onSuccess?.(...args);
    },
  });
}
