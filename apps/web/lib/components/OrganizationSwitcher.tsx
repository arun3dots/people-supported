"use client";

import { useMemo } from "react";
import { Building2, Check, ChevronDown, Loader2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  toast,
} from "@repo/ui/components/ui";
import { useAuth } from "../context/AuthContext";
import {
  useSwitchOrganizationMutation,
  useUserOrganizationsQuery,
} from "../queries/auth/useOrganizations";

export function OrganizationSwitcher() {
  const { user } = useAuth();
  const { data } = useUserOrganizationsQuery({
    enabled: Boolean(user?.tenantId),
  });
  const switchOrg = useSwitchOrganizationMutation();

  const organizations = data?.organizations ?? [];
  const current = useMemo(
    () =>
      organizations.find((org) => org.active) ??
      organizations.find((org) => org.tenantId === user?.tenantId),
    [organizations, user?.tenantId],
  );

  if (organizations.length < 2) return null;

  const onSelect = (tenantId: string) => {
    if (tenantId === current?.tenantId || switchOrg.isPending) return;
    switchOrg.mutate(tenantId, {
      onError: (err) =>
        toast({
          title: "Error",
          description:
            err instanceof Error
              ? err.message
              : "Could not switch organization",
          variant: "destructive",
        }),
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:outline-none focus:ring-0 disabled:opacity-60"
          disabled={switchOrg.isPending}
        >
          {switchOrg.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Building2 className="size-4 text-emerald-700" />
          )}
          <span className="max-w-44 truncate">
            {current?.tenantName ?? "Select organization"}
          </span>
          <ChevronDown className="size-4 text-slate-400" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60">
        <DropdownMenuLabel>Organizations</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {organizations.map((org) => (
          <DropdownMenuItem
            key={org.tenantId}
            className="flex cursor-pointer items-center justify-between gap-3 py-2.5"
            onSelect={() => onSelect(org.tenantId)}
          >
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-900">
                {org.tenantName}
              </p>
              <p className="truncate text-xs text-slate-500">{org.roleName}</p>
            </div>
            {org.tenantId === current?.tenantId && (
              <Check className="size-4 shrink-0 text-emerald-700" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
