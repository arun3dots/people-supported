"use client";

import { useState, useMemo } from "react";
import { Plus } from "lucide-react";
import {
  useGetStaffQuery,
  useGetPaginatedStaffQuery,
} from "../../../../lib/queries/staff";
import { useGetRolesListQuery } from "../../../../lib/queries/role/useGetRolesListQuery";
import { useGetSchemesQuery } from "../../../../lib/queries/facility/useGetSchemesQuery";
import { useGetPropertiesQuery } from "../../../../lib/queries/facility/useGetPropertiesQuery";
import { DeleteConfirmDialog } from "../../../../lib/components/shared/DeleteConfirmDialog";
import { EntityListView } from "../../../../lib/components/shared";
import { useListQueryState } from "../../../../lib/hooks";
import type { StaffMember } from "../../../../lib/types/staff";

import { StaffStatCards } from "./components/StaffStatCards";
import { StaffFilterSection } from "./components/StaffFilterSection";
import { useStaffColumns } from "./components/useStaffColumns";
import { StaffCard } from "./components/StaffCardGrid";
import { AddStaffMemberModal } from "./components/AddStaffMemberModal";
import { InviteManagedStaffModal } from "./components/InviteManagedStaffModal";
import { useStaffDirectoryActions } from "./components/useStaffDirectoryActions";
import { resolveStaffLocation } from "./components/staffUtils";

const STAFF_FILTERS = {
  role: "All Roles",
  scheme: "All Schemes",
  property: "All Properties",
  status: "All Status",
} as const;

export function StaffDirectory() {
  const [roleCategory, setRoleCategory] = useState<string>("all");

  const {
    defaultBranchId,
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
    confirmDelete,
    isDeleting,
  } = useStaffDirectoryActions();

  const {
    page,
    limit,
    search,
    searchInput,
    setSearchInput,
    filters,
    filterParams,
    setFilter,
    handlePageChange,
    handleLimitChange,
    resetFilters,
  } = useListQueryState({
    filters: STAFF_FILTERS,
    storageKey: "staff_page_size",
  });

  const { data: allStaff } = useGetStaffQuery();
  const { data: roles } = useGetRolesListQuery();
  const { data: schemesData } = useGetSchemesQuery();
  const { data: propertiesData } = useGetPropertiesQuery();

  const schemes = useMemo(
    () => (Array.isArray(schemesData) ? schemesData : []),
    [schemesData],
  );
  const properties = useMemo(
    () => (Array.isArray(propertiesData) ? propertiesData : []),
    [propertiesData],
  );

  const {
    data: paginatedResponse,
    isLoading,
    isError,
  } = useGetPaginatedStaffQuery({
    page,
    limit,
    search,
    status:
      filterParams.status === "Active" || filterParams.status === "Inactive"
        ? filterParams.status
        : undefined,
  });

  const rawStaffList = paginatedResponse?.data ?? [];
  const totalRecords = paginatedResponse?.total ?? 0;

  const counts = useMemo(() => {
    const list = allStaff ?? [];
    return {
      all: list.length,
      support: list.filter((s) => {
        const r = s.role?.name?.toLowerCase() || "";
        return (
          r.includes("support") ||
          r.includes("worker") ||
          r.includes("nurse") ||
          r.includes("carer")
        );
      }).length,
      managers: list.filter((s) =>
        (s.role?.name?.toLowerCase() || "").includes("manager"),
      ).length,
      admin: list.filter((s) =>
        (s.role?.name?.toLowerCase() || "").includes("admin"),
      ).length,
      other: list.filter((s) => {
        const r = s.role?.name?.toLowerCase() || "";
        return (
          !r.includes("support") &&
          !r.includes("worker") &&
          !r.includes("nurse") &&
          !r.includes("carer") &&
          !r.includes("manager") &&
          !r.includes("admin")
        );
      }).length,
    };
  }, [allStaff]);

  const roleOptions = useMemo(
    () => [
      { key: "all", label: "All Staff", count: counts.all },
      { key: "support", label: "Support Workers", count: counts.support },
      { key: "managers", label: "Managers", count: counts.managers },
      { key: "admin", label: "Admin", count: counts.admin },
      { key: "other", label: "Other Roles", count: counts.other },
    ],
    [counts],
  );

  const selectedScheme = filterParams.scheme;
  const selectedProperty = filterParams.property;

  const displayStaffList = useMemo(() => {
    return rawStaffList.filter((m) => {
      if (selectedScheme && selectedScheme !== STAFF_FILTERS.scheme) {
        const { schemeId } = resolveStaffLocation(m, schemes, properties);
        if (schemeId !== selectedScheme) return false;
      }

      if (selectedProperty && selectedProperty !== STAFF_FILTERS.property) {
        const { propertyId } = resolveStaffLocation(m, schemes, properties);
        if (propertyId !== selectedProperty) return false;
      }

      if (roleCategory === "all") return true;
      const r = m.role?.name?.toLowerCase() || "";
      if (roleCategory === "support") {
        return (
          r.includes("support") ||
          r.includes("worker") ||
          r.includes("nurse") ||
          r.includes("carer")
        );
      }
      if (roleCategory === "managers") return r.includes("manager");
      if (roleCategory === "admin") return r.includes("admin");
      if (roleCategory === "other") {
        return (
          !r.includes("support") &&
          !r.includes("worker") &&
          !r.includes("nurse") &&
          !r.includes("carer") &&
          !r.includes("manager") &&
          !r.includes("admin")
        );
      }
      return true;
    });
  }, [rawStaffList, roleCategory, selectedScheme, selectedProperty, schemes, properties]);

  const columns = useStaffColumns({
    onToggleStatus: toggleStatus,
    onDelete: setDeleteId,
    onViewProfile: handleViewProfile,
    managedByUserId: canManageAccounts ? managedByUserId : undefined,
    onManagedAction: canManageAccounts ? handleManagedAction : undefined,
    pendingActionUserId,
    schemes,
    properties,
  });

  return (
    <>
      <EntityListView<StaffMember>
        title="Staff Directory"
        description="Manage staff profiles, roles, qualifications, training and compliance records."
        overviewTitle="Staff Directory"
        storageKey="staff_directory_view_mode"
        onAdd={openAddStaff}
        addLabel="Add Staff"
        addIcon={<Plus className="size-4" />}
        stats={<StaffStatCards staff={allStaff} />}
        filters={
          <StaffFilterSection
            searchTerm={searchInput}
            setSearchTerm={setSearchInput}
            roleFilter={roleCategory}
            setRoleFilter={setRoleCategory}
            roleOptions={roleOptions}
            schemeFilter={filters.scheme ?? STAFF_FILTERS.scheme}
            setSchemeFilter={(value) => setFilter("scheme", value)}
            propertyFilter={filters.property ?? STAFF_FILTERS.property}
            setPropertyFilter={(value) => setFilter("property", value)}
            statusFilter={filters.status ?? STAFF_FILTERS.status}
            setStatusFilter={(value) => setFilter("status", value)}
            schemes={schemes}
            properties={properties}
            onReset={() => {
              setRoleCategory("all");
              resetFilters();
            }}
          />
        }
        columns={columns}
        data={displayStaffList}
        paginatedData={displayStaffList}
        renderCard={(member, idx) => (
          <StaffCard
            key={member.id}
            member={member}
            managedAccount={
              canManageAccounts ? managedByUserId.get(member.id) : undefined
            }
            schemes={schemes}
            properties={properties}
            showRightDivider={
              idx % 3 !== 2 && idx !== displayStaffList.length - 1
            }
            onToggleStatus={toggleStatus}
            onDelete={setDeleteId}
            onManagedAction={
              canManageAccounts ? handleManagedAction : undefined
            }
            onViewProfile={handleViewProfile}
          />
        )}
        onRowClick={(member) => handleViewProfile(member.id)}
        isLoading={isLoading}
        isError={isError}
        errorMessage="Error loading staff directory. Please try again."
        emptyTitle="No staff members found"
        emptyDescription="No staff profiles match your active search or filter criteria."
        pagination={{
          currentPage: page,
          pageSize: limit,
          totalRecords,
          onPageChange: handlePageChange,
          onLimitChange: handleLimitChange,
          showLimitSelector: true,
          entityName: "staff",
        }}
      />

      <AddStaffMemberModal
        open={isAddModalOpen}
        onOpenChange={setIsAddModalOpen}
        schemes={schemes}
        properties={properties}
        roles={roles ?? []}
      />

      <InviteManagedStaffModal
        open={isInviteModalOpen}
        onOpenChange={setIsInviteModalOpen}
        roles={managedDirectory?.roles ?? []}
        branches={managedDirectory?.branches ?? []}
        defaultBranchId={defaultBranchId}
      />

      <DeleteConfirmDialog
        isOpen={!!deleteId}
        title="Remove Staff Member"
        description="Are you sure you want to remove this staff member? This will deactivate their account and soft-delete their record per CQC guidelines."
        onOpenChange={(open) => !open && setDeleteId(null)}
        onConfirm={confirmDelete}
        isDeleting={isDeleting}
      />
    </>
  );
}
