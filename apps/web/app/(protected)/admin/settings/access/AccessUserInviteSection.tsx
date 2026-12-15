"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CREATE_MANAGED_STAFF,
  GET_MANAGED_STAFF,
  GET_STAFF,
  MANAGED_STAFF_ACTION,
} from "@repo/endpoints";
import {
  createManagedAccountSchema,
  type ManagedAccountDirectoryDTO,
} from "@repo/schema";
import { ManagedAccountsPanel } from "@repo/ui/components/ManagedAccountsPanel";
import { makeAPICall } from "../../../../../lib/api";

export function AccessUserInviteSection() {
  const enabled =
    process.env.NEXT_PUBLIC_COGNITO_PROVISIONING_ENABLED === "true";
  const client = useQueryClient();
  const key = [GET_MANAGED_STAFF];
  const query = useQuery({
    queryKey: key,
    enabled,
    queryFn: () => makeAPICall<ManagedAccountDirectoryDTO>(GET_MANAGED_STAFF),
    refetchInterval: (current) =>
      current.state.data?.accounts.some(
        (account) => account.active && account.phase !== "Activated",
      )
        ? 15_000
        : false,
  });

  if (!enabled) return null;

  const refreshAccessData = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: [GET_STAFF] }),
      client.invalidateQueries({ queryKey: ["access-console"] }),
    ]);
  };

  return (
    <section className="space-y-4 rounded-2xl border border-slate-100 bg-white p-6">
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-slate-900">
          Invite and connect users
        </h2>
        <p className="text-sm text-slate-600">
          Invite new users to this organization or connect someone who already
          uses Cantra in another organization or application with their existing
          Managed Login account.
        </p>
      </div>
      {query.isPending ? (
        <p role="status" className="text-sm text-slate-600">
          Loading organization accounts…
        </p>
      ) : query.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {query.error.message}
        </p>
      ) : (
        <ManagedAccountsPanel
          {...query.data}
          onCreate={async (fields, requestId) => {
            const dto = createManagedAccountSchema.parse({
              ...Object.fromEntries(fields),
              requestId,
            });
            try {
              await makeAPICall(CREATE_MANAGED_STAFF, dto);
            } finally {
              await refreshAccessData();
            }
          }}
          onAction={async (userId, action) => {
            await makeAPICall(MANAGED_STAFF_ACTION, { action }, {}, { userId });
            await refreshAccessData();
          }}
        />
      )}
    </section>
  );
}
