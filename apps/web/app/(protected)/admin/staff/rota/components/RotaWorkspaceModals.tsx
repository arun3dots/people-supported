"use client";

import React from "react";
import type { CareSetting } from "@repo/rota-engine";
import type { PropertyItem, SchemeItem } from "../../../../../../lib/types/facility";
import type { Resident } from "../../../../../../lib/types/resident";
import type {
  BranchRotaPolicyResponse,
  RotaPatternItem,
  ShiftRoleSlotItem,
} from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";
import { AgencyBookingModal } from "./AgencyBookingModal";
import { ApplyPatternModal } from "./ApplyPatternModal";
import { PublishGapOverrideModal, UnlockPeriodModal } from "./PeriodModals";
import { ShiftDetailsModal } from "./ShiftDetailsModal";
import { SlotActionModal } from "./SlotActionModal";
import {
  UnifiedShiftSlotModal,
  type UnifiedShiftEditorPrefill,
} from "./UnifiedShiftSlotModal";

interface RotaWorkspaceModalsProps {
  branchId?: string;
  weekStartKey: string;
  fromDateKey: string;
  toDateKey: string;
  careSetting: CareSetting;
  policyData?: BranchRotaPolicyResponse;
  wings: Array<{ id: string; name: string }>;
  schemes: SchemeItem[];
  properties: PropertyItem[];
  staffList: StaffMember[];
  residents: Resident[];
  isLocked: boolean;
  canWrite: boolean;
  canDelete: boolean;
  canManageAgency: boolean;
  detailsShift: {
    shift: Shift;
    staffName: string;
    staffRole?: string;
    dayLabel: string;
  } | null;
  onCloseDetails: () => void;
  onEditFromDetails: (shift: Shift) => void;
  editorOpen: boolean;
  editingShift: Shift | null;
  editorPrefill: UnifiedShiftEditorPrefill | null;
  onEditorOpenChange: (open: boolean) => void;
  slotActionTarget: { shift: Shift; slot: ShiftRoleSlotItem } | null;
  onCloseSlotAction: () => void;
  agencyTarget: { shift: Shift; slot: ShiftRoleSlotItem } | null;
  onOpenAgency: (shift: Shift, slot: ShiftRoleSlotItem) => void;
  onCloseAgency: () => void;
  applyPatternOpen: boolean;
  selectedPattern: RotaPatternItem | null;
  onApplyPatternOpenChange: (open: boolean) => void;
  gapOverrideModal: string[] | null;
  onCloseGapOverride: () => void;
  isPublishing: boolean;
  onConfirmPublishOverride: (reason: string) => Promise<void>;
  unlockModalOpen: boolean;
  onUnlockModalOpenChange: (open: boolean) => void;
  isUnlocking: boolean;
  onConfirmUnlock: (reason: string) => Promise<void>;
}

export function RotaWorkspaceModals({
  branchId,
  weekStartKey,
  fromDateKey,
  toDateKey,
  careSetting,
  policyData,
  wings,
  schemes,
  properties,
  staffList,
  residents,
  isLocked,
  canWrite,
  canDelete,
  canManageAgency,
  detailsShift,
  onCloseDetails,
  onEditFromDetails,
  editorOpen,
  editingShift,
  editorPrefill,
  onEditorOpenChange,
  slotActionTarget,
  onCloseSlotAction,
  agencyTarget,
  onOpenAgency,
  onCloseAgency,
  applyPatternOpen,
  selectedPattern,
  onApplyPatternOpenChange,
  gapOverrideModal,
  onCloseGapOverride,
  isPublishing,
  onConfirmPublishOverride,
  unlockModalOpen,
  onUnlockModalOpenChange,
  isUnlocking,
  onConfirmUnlock,
}: RotaWorkspaceModalsProps): React.JSX.Element {
  return (
    <>
      <ShiftDetailsModal
        open={Boolean(detailsShift)}
        onOpenChange={(open) => !open && onCloseDetails()}
        shift={detailsShift?.shift ?? null}
        staffName={detailsShift?.staffName}
        staffRole={detailsShift?.staffRole}
        dayLabel={detailsShift?.dayLabel}
        residents={residents}
        schemes={schemes}
        properties={properties}
        isLocked={isLocked}
        canWrite={canWrite}
        onEditShift={onEditFromDetails}
      />

      <UnifiedShiftSlotModal
        open={editorOpen}
        onOpenChange={onEditorOpenChange}
        branchId={branchId}
        editingShift={editingShift}
        prefill={editorPrefill}
        careSetting={careSetting}
        availableRoles={policyData?.defaultOperationalRoles}
        wings={wings}
        schemes={schemes}
        staffList={staffList}
        residents={residents}
        defaultBreakMinutes={policyData?.policy.defaultBreakMinutes}
        defaultBreaksPaid={policyData?.policy.breaksPaid}
        canDelete={canDelete}
      />

      <SlotActionModal
        open={Boolean(slotActionTarget)}
        onOpenChange={(open) => !open && onCloseSlotAction()}
        branchId={branchId}
        shift={slotActionTarget?.shift ?? null}
        slot={slotActionTarget?.slot ?? null}
        staffList={staffList}
        isLocked={isLocked}
        canManageAgency={canManageAgency}
        onOpenAgencyModal={onOpenAgency}
      />

      <AgencyBookingModal
        open={Boolean(agencyTarget)}
        onOpenChange={(open) => !open && onCloseAgency()}
        shift={agencyTarget?.shift ?? null}
        slot={agencyTarget?.slot ?? null}
      />

      <ApplyPatternModal
        open={applyPatternOpen}
        onOpenChange={onApplyPatternOpenChange}
        branchId={branchId}
        defaultFromDate={fromDateKey}
        defaultToDate={toDateKey}
        initialPattern={selectedPattern}
      />

      <PublishGapOverrideModal
        open={Boolean(gapOverrideModal)}
        onOpenChange={(open) => !open && onCloseGapOverride()}
        weekStartDate={weekStartKey}
        gapMessages={gapOverrideModal ?? []}
        isSubmitting={isPublishing}
        onConfirm={onConfirmPublishOverride}
      />

      <UnlockPeriodModal
        open={unlockModalOpen}
        onOpenChange={onUnlockModalOpenChange}
        weekStartDate={weekStartKey}
        isSubmitting={isUnlocking}
        onConfirm={onConfirmUnlock}
      />
    </>
  );
}
