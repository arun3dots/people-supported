"use client";

import React, { useState } from "react";
import { Spinner, Text } from "@repo/ui/components/ui";
import type {
  RotaPatternItem,
  ShiftRoleSlotItem,
} from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import { OpenAgencyBoardView } from "./OpenAgencyBoardView";
import { PersistedAttendanceView } from "./PersistedAttendanceView";
import { ResidentSupportView } from "./ResidentSupportView";
import { RotaControlBar } from "./RotaControlBar";
import { RotaSetupView } from "./RotaSetupView";
import { RotaWorkspaceModals } from "./RotaWorkspaceModals";
import { RotaWorkspaceTabs } from "./RotaWorkspaceTabs";
import { SafeStaffingGapBanner } from "./SafeStaffingGapBanner";
import { SlReconciliationView } from "./SlReconciliationView";
import type { UnifiedShiftEditorPrefill } from "./UnifiedShiftSlotModal";
import { WeeklyRotaScheduleTable } from "./WeeklyRotaScheduleTable";
import { WingCoverageView } from "./WingCoverageView";
import { getStaffOperationalRoleLabel } from "./rotaWorkspaceUtils";
import { useRotaWorkspaceState } from "./useRotaWorkspaceState";

export function RotaContainer(): React.JSX.Element {
  const ws = useRotaWorkspaceState();

  const [detailsShift, setDetailsShift] = useState<{
    shift: Shift;
    staffName: string;
    staffRole?: string;
    dayLabel: string;
  } | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [editorPrefill, setEditorPrefill] =
    useState<UnifiedShiftEditorPrefill | null>(null);
  const [slotActionTarget, setSlotActionTarget] = useState<{
    shift: Shift;
    slot: ShiftRoleSlotItem;
  } | null>(null);
  const [agencyTarget, setAgencyTarget] = useState<{
    shift: Shift;
    slot: ShiftRoleSlotItem;
  } | null>(null);
  const [applyPatternOpen, setApplyPatternOpen] = useState(false);
  const [selectedPattern, setSelectedPattern] =
    useState<RotaPatternItem | null>(null);

  if (ws.isLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center font-sans">
        <Spinner />
        <Text size="md" weight="medium" variant="subdued" className="mt-3">
          Loading Multi-Setting Rota Workspace&hellip;
        </Text>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-12 font-sans">
      <RotaControlBar
        branchName={ws.policyData?.branchName ?? ""}
        careSetting={ws.careSetting}
        fromDateKey={ws.fromDateKey}
        toDateKey={ws.toDateKey}
        horizonWeeks={ws.horizonWeeks}
        onHorizonChange={ws.setHorizonWeeks}
        onPrevRange={ws.goPrevRange}
        onToday={ws.goToday}
        onNextRange={ws.goNextRange}
        periodStatus={ws.periodStatus}
        draftShiftCount={ws.draftShiftCount}
        canWrite={ws.permissions.canWrite}
        canPublish={ws.permissions.canPublish}
        isPublishing={ws.isPublishing}
        isLocking={ws.isLocking}
        onPublishWeek={() => ws.handlePublishWeek()}
        onLockWeek={ws.handleLockWeek}
        onUnlockWeek={() => ws.setUnlockModalOpen(true)}
        onOpenApplyPattern={() => {
          setSelectedPattern(null);
          setApplyPatternOpen(true);
        }}
        onAddShift={() => {
          setEditingShift(null);
          setEditorPrefill({ dateStr: ws.fromDateKey });
          setEditorOpen(true);
        }}
        onExportCsv={ws.handleExportCsv}
      />

      <SafeStaffingGapBanner
        evaluation={ws.gapEval}
        isLoading={ws.gapsLoading}
        onInspectCoverage={() => ws.handleTabChange("coverage")}
        onOpenAgencyBoard={() => ws.handleTabChange("open-agency")}
      />

      <RotaWorkspaceTabs
        activeTab={ws.activeTab}
        onTabChange={ws.handleTabChange}
        careSetting={ws.careSetting}
        terminology={ws.terminology}
        canManagePolicy={ws.permissions.canManagePolicy}
        openSlotCount={ws.openSlotCount}
        wings={ws.wings}
        schemes={ws.schemes}
        staffList={ws.staffList}
        wingFilter={ws.wingFilter}
        onWingFilterChange={ws.setWingFilter}
        schemeFilter={ws.schemeFilter}
        onSchemeFilterChange={ws.setSchemeFilter}
        staffFilter={ws.staffFilter}
        onStaffFilterChange={ws.setStaffFilter}
      />

      {ws.activeTab === "staff" && (
        <WeeklyRotaScheduleTable
          days={ws.days}
          horizonWeeks={ws.horizonWeeks}
          staffList={ws.filteredStaff}
          shifts={ws.shifts}
          availabilities={ws.availabilities}
          schemes={ws.schemes}
          properties={ws.properties}
          isLocked={ws.isLocked}
          onSelectShift={(shift, staffName, dayLabel) => {
            const matched = ws.staffList.find((m) => m.fullName === staffName);
            setDetailsShift({
              shift,
              staffName,
              staffRole: matched
                ? getStaffOperationalRoleLabel(matched)
                : undefined,
              dayLabel,
            });
          }}
          onAddShiftBlock={(staff, day) => {
            setEditingShift(null);
            setEditorPrefill({ staffId: staff.id, dateStr: day.dateStr });
            setEditorOpen(true);
          }}
          onSelectOpenSlot={(shift, slot) =>
            setSlotActionTarget({ shift, slot })
          }
        />
      )}

      {ws.activeTab === "coverage" && (
        <WingCoverageView
          terminology={ws.terminology}
          wings={ws.wings}
          days={ws.days}
          shifts={ws.shifts}
          gapEvaluation={ws.gapEval}
          isLocked={ws.isLocked}
          onSelectSlot={(shift, slot) => setSlotActionTarget({ shift, slot })}
          onAddShiftForWing={(wingIdVal, dateStr, shiftBand) => {
            setEditingShift(null);
            setEditorPrefill({ wingId: wingIdVal, dateStr, shiftBand });
            setEditorOpen(true);
          }}
        />
      )}

      {ws.activeTab === "residents" && (
        <ResidentSupportView
          terminology={ws.terminology}
          residents={ws.residents}
          staffList={ws.staffList}
          shifts={ws.shifts}
          days={ws.days}
          horizonWeeks={ws.horizonWeeks}
          isLocked={ws.isLocked}
          onSelectShift={(shift, staffName, dayLabel) =>
            setDetailsShift({ shift, staffName, dayLabel })
          }
          onAddResidentShift={(residentId, dateStr, shiftCategory) => {
            setEditingShift(null);
            setEditorPrefill({ residentId, dateStr, shiftCategory });
            setEditorOpen(true);
          }}
        />
      )}

      {ws.activeTab === "open-agency" && (
        <OpenAgencyBoardView
          branchId={ws.branchId}
          fromIso={ws.fromIso}
          toIso={ws.toIso}
          shifts={ws.shifts}
          canManageAgency={ws.permissions.canManageAgency}
          canManageRequests={ws.permissions.canManageRequests}
          isLocked={ws.isLocked}
          onAssignSlot={(shift, slot) => setSlotActionTarget({ shift, slot })}
          onBookAgency={(shift, slot) => setAgencyTarget({ shift, slot })}
        />
      )}

      {ws.activeTab === "attendance" && (
        <PersistedAttendanceView
          branchId={ws.branchId}
          fromIso={ws.fromIso}
          toIso={ws.toIso}
          canWrite={ws.permissions.canWrite}
        />
      )}

      {ws.activeTab === "reconciliation" && (
        <SlReconciliationView
          branchId={ws.branchId}
          fromDateKey={ws.fromDateKey}
          toDateKey={ws.toDateKey}
          schemes={ws.schemes}
          residents={ws.residents}
          canManagePolicy={ws.permissions.canManagePolicy}
        />
      )}

      {ws.activeTab === "setup" && ws.policyData && (
        <RotaSetupView
          policyData={ws.policyData}
          canManagePolicy={ws.permissions.canManagePolicy}
          onApplyPattern={(pattern) => {
            setSelectedPattern(pattern);
            setApplyPatternOpen(true);
          }}
        />
      )}

      <RotaWorkspaceModals
        branchId={ws.branchId}
        weekStartKey={ws.weekStartKey}
        fromDateKey={ws.fromDateKey}
        toDateKey={ws.toDateKey}
        careSetting={ws.careSetting}
        policyData={ws.policyData}
        wings={ws.wings}
        schemes={ws.schemes}
        properties={ws.properties}
        staffList={ws.staffList}
        residents={ws.residents}
        isLocked={ws.isLocked}
        canWrite={ws.permissions.canWrite}
        canDelete={ws.permissions.canDelete}
        canManageAgency={ws.permissions.canManageAgency}
        detailsShift={detailsShift}
        onCloseDetails={() => setDetailsShift(null)}
        onEditFromDetails={(shift) => {
          setDetailsShift(null);
          setEditingShift(shift);
          setEditorPrefill(null);
          setEditorOpen(true);
        }}
        editorOpen={editorOpen}
        editingShift={editingShift}
        editorPrefill={editorPrefill}
        onEditorOpenChange={(open) => {
          setEditorOpen(open);
          if (!open) {
            setEditingShift(null);
            setEditorPrefill(null);
          }
        }}
        slotActionTarget={slotActionTarget}
        onCloseSlotAction={() => setSlotActionTarget(null)}
        agencyTarget={agencyTarget}
        onOpenAgency={(shift, slot) => setAgencyTarget({ shift, slot })}
        onCloseAgency={() => setAgencyTarget(null)}
        applyPatternOpen={applyPatternOpen}
        selectedPattern={selectedPattern}
        onApplyPatternOpenChange={setApplyPatternOpen}
        gapOverrideModal={ws.gapOverrideModal}
        onCloseGapOverride={() => ws.setGapOverrideModal(null)}
        isPublishing={ws.isPublishing}
        onConfirmPublishOverride={ws.handlePublishWeek}
        unlockModalOpen={ws.unlockModalOpen}
        onUnlockModalOpenChange={ws.setUnlockModalOpen}
        isUnlocking={ws.isLocking}
        onConfirmUnlock={ws.handleUnlockWeek}
      />
    </div>
  );
}
