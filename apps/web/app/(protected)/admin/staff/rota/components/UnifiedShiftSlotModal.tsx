"use client";

import React, { useMemo } from "react";
import {
  getDefaultOperationalRolesForSetting,
  type CareSetting,
  type OperationalRoleDefinition,
} from "@repo/rota-engine";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
} from "@repo/ui/components/ui";
import type { SchemeItem } from "../../../../../../lib/types/facility";
import type { Resident } from "../../../../../../lib/types/resident";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";
import { CompliancePrecheckPanel } from "./CompliancePrecheckPanel";
import { ShiftSlotsEditor } from "./ShiftSlotsEditor";
import { UnifiedShiftFormFields } from "./UnifiedShiftFormFields";
import type { UnifiedShiftEditorPrefill } from "./unifiedShiftSlot.util";
import { useUnifiedShiftSlotForm } from "./useUnifiedShiftSlotForm";

export type { UnifiedShiftEditorPrefill };

interface UnifiedShiftSlotModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId?: string;
  editingShift?: Shift | null;
  prefill?: UnifiedShiftEditorPrefill | null;
  careSetting?: CareSetting;
  availableRoles?: readonly OperationalRoleDefinition[];
  wings: Array<{ id: string; name: string }>;
  schemes?: SchemeItem[];
  staffList: StaffMember[];
  residents: Resident[];
  defaultBreakMinutes?: number;
  defaultBreaksPaid?: boolean;
  canDelete?: boolean;
}

export function UnifiedShiftSlotModal({
  open,
  onOpenChange,
  branchId,
  editingShift,
  prefill,
  careSetting = "SupportedLiving",
  availableRoles,
  wings,
  schemes = [],
  staffList,
  residents,
  defaultBreakMinutes = 30,
  defaultBreaksPaid = false,
  canDelete = false,
}: UnifiedShiftSlotModalProps): React.JSX.Element {
  const roles = useMemo(
    () => availableRoles ?? getDefaultOperationalRolesForSetting(careSetting),
    [availableRoles, careSetting],
  );
  const defaultRole = roles[0]?.code ?? "SupportWorker";

  const form = useUnifiedShiftSlotForm({
    open,
    branchId,
    editingShift,
    prefill,
    defaultRole,
    defaultBreakMinutes,
    defaultBreaksPaid,
    onClose: () => onOpenChange(false),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="3xl"
        className="font-sans max-h-[92vh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="text-slate-900">
            {editingShift
              ? "Edit Shift & Role Slots"
              : "Create Shift & Role Slots"}
          </DialogTitle>
          <DialogDescription>
            UK wall-clock times (DST-safe Europe/London) with multi-role slots
            and live CQC Reg 18 compliance pre-checks.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit} className="space-y-4">
          {form.formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {form.formError}
            </div>
          )}

          <UnifiedShiftFormFields
            ukDateKey={form.ukDateKey}
            onUkDateKeyChange={form.setUkDateKey}
            startHHMM={form.startHHMM}
            onStartHHMMChange={form.setStartHHMM}
            endHHMM={form.endHHMM}
            onEndHHMMChange={form.setEndHHMM}
            shiftCategory={form.shiftCategory}
            onShiftCategoryChange={form.setShiftCategory}
            shiftBand={form.shiftBand}
            onShiftBandChange={form.setShiftBand}
            status={form.status}
            onStatusChange={form.setStatus}
            wingId={form.wingId}
            onWingIdChange={form.setWingId}
            wings={wings}
            schemeId={form.schemeId}
            onSchemeIdChange={form.setSchemeId}
            schemes={schemes}
            breakMins={form.breakMins}
            onBreakMinsChange={form.setBreakMins}
            isBreakPaid={form.isBreakPaid}
            onIsBreakPaidChange={form.setIsBreakPaid}
            residents={residents}
            selectedResidentIds={form.selectedResidentIds}
            onToggleResident={form.toggleResident}
          />

          <ShiftSlotsEditor
            slots={form.slots}
            onChange={form.setSlots}
            availableRoles={roles}
            staffList={staffList}
            onStaffSelected={form.runPrecheckForSlot}
          />

          {form.slots.map((sl) => {
            if (!sl.assignedUserId) return null;
            const st = staffList.find((m) => m.id === sl.assignedUserId);
            return (
              <CompliancePrecheckPanel
                key={sl.key}
                staffName={st?.fullName || "Selected staff"}
                result={form.prechecks[sl.key]}
                isChecking={form.isCheckingCompliance}
              />
            );
          })}

          {form.needsOverride && !form.hasHardBlocks && (
            <div className="space-y-1">
              <Label required className="text-md font-bold text-slate-800">
                Compliance Override Justification
              </Label>
              <Textarea
                rows={2}
                value={form.overrideReason}
                onChange={(e) => form.setOverrideReason(e.target.value)}
                placeholder="Provide manager rationale for compliance override..."
              />
            </div>
          )}

          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">
              Shift Notes
            </Label>
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(e) => form.setNotes(e.target.value)}
              placeholder="Handover expectations, keyworker focus, or clinical notes..."
            />
          </div>

          <DialogFooter className="gap-2">
            {editingShift && canDelete && (
              <Button
                type="button"
                variant="outline"
                disabled={form.isDeleting}
                onClick={form.handleDelete}
                className="mr-auto text-rose-700 border-rose-200 hover:bg-rose-50"
              >
                {form.isDeleting ? "Deleting..." : "Delete Shift"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="lg"
              variant="primary"
              disabled={form.isSaving || form.hasHardBlocks}
            >
              {form.isSaving
                ? "Saving..."
                : editingShift
                  ? "Save Shift Changes"
                  : "Create Shift"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
