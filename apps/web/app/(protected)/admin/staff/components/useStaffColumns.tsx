"use client";

import React, { useMemo } from "react";
import { Loader2, Mail, MapPin, Phone, RefreshCw } from "lucide-react";
import type {
  ManagedAccountActionDTO,
  ManagedAccountStatusDTO,
} from "@repo/schema";
import { Badge, Button, Text } from "@repo/ui/components/ui";
import type {
  PropertyItem,
  SchemeItem,
} from "../../../../../lib/types/facility";
import type { StaffMember } from "../../../../../lib/types/staff";
import { RowActions } from "../../../../../lib/components/shared/RowActions";
import type {
  TableColumn,
  BadgeState,
} from "../../../../../lib/components/shared/tableColumns";
import {
  buildStaffMenuActions,
  resolveStaffQuickAction,
  resolveStaffStatusDisplay,
} from "./managedStaffHelpers";
import {
  getStaffInitials,
  getStaffRoleBadgeState,
  resolveStaffLocation,
} from "./staffUtils";

interface UseStaffColumnsProps {
  onToggleStatus: (id: string, currentStatus: boolean) => void;
  onDelete: (id: string) => void;
  onViewProfile: (id: string) => void;
  managedByUserId?: ReadonlyMap<string, ManagedAccountStatusDTO>;
  onManagedAction?: (
    userId: string,
    action: ManagedAccountActionDTO["action"],
  ) => void;
  pendingActionUserId?: string | null;
  schemes?: SchemeItem[];
  properties?: PropertyItem[];
}

export function getStaffStatusBadgeState(isActive: boolean): BadgeState {
  return isActive ? "success" : "inactive";
}

export function useStaffColumns({
  onToggleStatus,
  onDelete,
  onViewProfile,
  managedByUserId,
  onManagedAction,
  pendingActionUserId,
  schemes = [],
  properties = [],
}: UseStaffColumnsProps): TableColumn<StaffMember>[] {
  return useMemo<TableColumn<StaffMember>[]>(
    () => [
      {
        kind: "index",
        id: "index",
        header: "#",
      },
      {
        kind: "person",
        id: "staffMember",
        accessorKey: "fullName",
        header: "Staff Member",
        maxWidthClassName: "max-w-56",
        avatar: true,
        avatarClassName: "size-10 shrink-0 bg-surface-primary-light",
        fallbackClassName:
          "bg-surface-primary-light text-primary font-semibold text-md",
        getTitle: (m) => m.fullName || "—",
        getSubtitle: (m) => m.department || m.contractType || null,
        getInitials: (m) => getStaffInitials(m.fullName),
        getImageUrl: (m) => m.avatarUrl || null,
      },
      {
        id: "role",
        header: "Role",
        cell: ({ row }) => {
          const roleName = row.original.role?.name;
          return (
            <Badge
              variant="secondary"
              state={roleName ? getStaffRoleBadgeState(roleName) : "inactive"}
              className="px-2.5 py-0.5 shadow-none font-medium"
            >
              {roleName || "Unassigned"}
            </Badge>
          );
        },
      },
      {
        id: "location",
        header: "Location",
        cell: ({ row }) => {
          const { schemeName, propertyName } = resolveStaffLocation(
            row.original,
            schemes,
            properties,
          );
          const primary = propertyName || schemeName;
          const secondary = propertyName && schemeName ? schemeName : null;
          return (
            <div className="flex items-start gap-1.5 max-w-44">
              <MapPin className="size-3.5 text-slate-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <Text
                  size="md"
                  weight={primary ? "medium" : "regular"}
                  className={
                    primary
                      ? "text-slate-800 truncate"
                      : "text-slate-400 truncate"
                  }
                >
                  {primary || "Unassigned"}
                </Text>
                {secondary && (
                  <Text size="xs" variant="muted" className="truncate">
                    {secondary}
                  </Text>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: "contact",
        header: "Contact",
        cell: ({ row }) => {
          const member = row.original;
          const phone = member.phoneNumber?.trim();
          return (
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-1.5">
                <Mail className="size-3 text-slate-400 shrink-0" />
                <Text
                  size="md"
                  className="text-slate-700 truncate max-w-48"
                >
                  {member.email || "—"}
                </Text>
              </div>
              {phone && (
                <div className="flex items-center gap-1.5">
                  <Phone className="size-3 text-slate-400 shrink-0" />
                  <Text size="xs" variant="muted" className="truncate max-w-48">
                    {phone}
                  </Text>
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: "status",
        accessorKey: "isActive",
        header: "Status",
        enableSorting: false,
        cell: ({ row }) => {
          const member = row.original;
          const managed = managedByUserId?.get(member.id);
          const status = resolveStaffStatusDisplay(member, managed);
          const legacyInteractive = !managed && member.authMode !== "Cognito";
          return (
            <div
              className="flex flex-col items-start gap-0.5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-1.5">
                <Badge
                  variant="secondary"
                  state={status.state}
                  className={
                    legacyInteractive
                      ? "cursor-pointer px-2.5 py-0.5 shadow-none font-medium"
                      : "px-2.5 py-0.5 shadow-none font-medium"
                  }
                  onClick={
                    legacyInteractive
                      ? () => onToggleStatus(member.id, member.isActive)
                      : undefined
                  }
                >
                  {status.label}
                </Badge>
                {member.isOnLeave && (
                  <Badge
                    variant="secondary"
                    state="warning"
                    className="px-2 py-0.5 shadow-none font-medium"
                  >
                    On Leave
                  </Badge>
                )}
              </div>
              {status.errorText ? (
                <Text size="xs" className="text-red-600 font-medium">
                  {status.errorText}
                </Text>
              ) : (
                status.sublabel && (
                  <Text size="xs" variant="muted">
                    {status.sublabel}
                  </Text>
                )
              )}
            </div>
          );
        },
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => {
          const member = row.original;
          const managed = managedByUserId?.get(member.id);
          const quickAction = resolveStaffQuickAction(managed);
          const isBusy = pendingActionUserId === member.id;
          const { extra, allowDelete } = buildStaffMenuActions({
            member,
            managed,
            onViewProfile,
            onManagedAction,
            onToggleStatus,
          });
          return (
            <div
              className="flex items-center justify-end gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              {quickAction && onManagedAction && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => onManagedAction(member.id, quickAction.action)}
                  className="h-8 gap-1.5 rounded-lg border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                >
                  {isBusy ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : quickAction.action === "retry" ? (
                    <RefreshCw className="size-3.5" />
                  ) : (
                    <Mail className="size-3.5" />
                  )}
                  {quickAction.label}
                </Button>
              )}
              <RowActions
                onDelete={allowDelete ? () => onDelete(member.id) : undefined}
                deleteLabel="Remove Staff Member"
                extra={extra}
              />
            </div>
          );
        },
      },
    ],
    [
      onToggleStatus,
      onDelete,
      onViewProfile,
      managedByUserId,
      onManagedAction,
      pendingActionUserId,
      schemes,
      properties,
    ],
  );
}
