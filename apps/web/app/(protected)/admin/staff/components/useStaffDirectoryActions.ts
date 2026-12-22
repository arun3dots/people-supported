"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { GET_STAFF } from "@repo/endpoints";
import type { ManagedAccountActionDTO } from "@repo/schema";
import { toast } from "@repo/ui/components/ui";
import { useAuth } from "../../../../../lib/context/AuthContext";
import {
  useDeleteStaffMutationQuery,
  useGetManagedStaffQuery,
  useManagedStaffActionMutation,
  useUpdateStaffStatusMutationQuery,
} from "../../../../../lib/queries/staff";
import { formatManagedActionToast } from "./managedStaffHelpers";

export function useStaffDirectoryActions() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const cognitoProvisioningEnabled =
    process.env.NEXT_PUBLIC_COGNITO_PROVISIONING_ENABLED === "true";
  const canManageAccounts =
    cognitoProvisioningEnabled &&
    ["ADMIN", "MANAGER"].includes(user?.roleName?.toUpperCase() ?? "");

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [pendingActionUserId, setPendingActionUserId] = useState<string | null>(
    null,
  );

  const { data: managedDirectory } = useGetManagedStaffQuery(canManageAccounts);

  const managedByUserId = useMemo(
    () =>
      new Map(
        (managedDirectory?.accounts ?? []).map((acc) => [acc.userId, acc]),
      ),
    [managedDirectory?.accounts],
  );

  const statusMutation = useUpdateStaffStatusMutationQuery({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [GET_STAFF] });
      toast({
        title: "Success",
        description: "Staff status updated successfully",
        variant: "success",
      });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update status",
        variant: "error",
      });
    },
  });

  const deleteMutation = useDeleteStaffMutationQuery({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [GET_STAFF] });
      setDeleteId(null);
      toast({
        title: "Success",
        description: "Staff member removed successfully",
        variant: "success",
      });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to remove staff",
        variant: "error",
      });
    },
  });

  const managedActionMutation = useManagedStaffActionMutation();

  const toggleStatus = useCallback(
    (id: string, currentStatus: boolean) => {
      statusMutation.mutate({
        id,
        payload: { status: currentStatus ? "Inactive" : "Active" },
      });
    },
    [statusMutation],
  );

  const handleManagedAction = useCallback(
    async (userId: string, action: ManagedAccountActionDTO["action"]) => {
      setPendingActionUserId(userId);
      try {
        await managedActionMutation.mutateAsync({ userId, action });
        const feedback = formatManagedActionToast(action);
        toast({ ...feedback, variant: "success" });
      } catch (error) {
        toast({
          title: "Action Failed",
          description:
            error instanceof Error
              ? error.message
              : "Could not complete account action.",
          variant: "error",
        });
      } finally {
        setPendingActionUserId(null);
      }
    },
    [managedActionMutation],
  );

  const handleViewProfile = useCallback(
    (id: string) => router.push(`/admin/staff/${id}`),
    [router],
  );

  const openAddStaff = useCallback(() => {
    if (cognitoProvisioningEnabled) {
      setIsInviteModalOpen(true);
    } else {
      setIsAddModalOpen(true);
    }
  }, [cognitoProvisioningEnabled]);

  return {
    defaultBranchId: user?.activeBranchId,
    canManageAccounts,
    managedDirectory,
    managedByUserId,
    deleteId,
    setDeleteId,
    isAddModalOpen,
    setIsAddModalOpen,
    isInviteModalOpen,
    setIsInviteModalOpen,
    pendingActionUserId,
    toggleStatus,
    handleManagedAction,
    handleViewProfile,
    openAddStaff,
    confirmDelete: () => deleteId && deleteMutation.mutate(deleteId),
    isDeleting: deleteMutation.isPending,
  };
}
