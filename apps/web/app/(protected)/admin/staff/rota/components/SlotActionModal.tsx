"use client";

import React, { useEffect, useState } from "react";
import { Building2, Megaphone, RotateCcw, UserCheck } from "lucide-react";
import type { ComplianceEvaluationResult } from "@repo/rota-engine";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import {
  useAssignShiftSlotMutation,
  useCreateOpenShiftOfferMutation,
  usePrecheckShiftComplianceMutation,
  useReopenShiftSlotMutation,
} from "../../../../../../lib/queries/shifts";
import type { ShiftRoleSlotItem } from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";
import { CompliancePrecheckPanel } from "./CompliancePrecheckPanel";
import {
  extractRotaApiError,
  formatShiftUkTimeRange,
  getShiftUkDateKey,
  getStaffOperationalRoleLabel,
} from "./rotaWorkspaceUtils";

interface SlotActionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId?: string;
  shift: Shift | null;
  slot: ShiftRoleSlotItem | null;
  staffList: StaffMember[];
  isLocked?: boolean;
  canManageAgency: boolean;
  onOpenAgencyModal: (shift: Shift, slot: ShiftRoleSlotItem) => void;
}

export function SlotActionModal({
  open,
  onOpenChange,
  branchId,
  shift,
  slot,
  staffList,
  isLocked = false,
  canManageAgency,
  onOpenAgencyModal,
}: SlotActionModalProps): React.JSX.Element {
  const { toast } = useToast();
  const [selectedUserId, setSelectedUserId] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [serverNeedsOverride, setServerNeedsOverride] = useState(false);
  const [precheck, setPrecheck] = useState<ComplianceEvaluationResult | null>(
    null,
  );

  const precheckMutation = usePrecheckShiftComplianceMutation();
  const assignMutation = useAssignShiftSlotMutation();
  const reopenMutation = useReopenShiftSlotMutation();
  const broadcastMutation = useCreateOpenShiftOfferMutation();

  useEffect(() => {
    if (open) {
      setSelectedUserId(slot?.assignedUserId ?? "");
      setOverrideReason("");
      setServerNeedsOverride(false);
      setPrecheck(null);
    }
  }, [open, slot?.id, slot?.assignedUserId]);

  if (!shift || !slot) return <></>;

  const selectedStaff = staffList.find((s) => s.id === selectedUserId);

  const handleStaffChange = async (userId: string) => {
    setSelectedUserId(userId);
    setServerNeedsOverride(false);
    setPrecheck(null);
    if (!userId) return;
    try {
      const res = await precheckMutation.mutateAsync({
        branchId,
        userId,
        shiftId: shift.id,
        startTime: shift.startTime,
        endTime: shift.endTime,
        shiftCategory: shift.shiftCategory,
        operationalRole: slot.operationalRole,
        requiresNmcPin: slot.requiresNmcPin || slot.isNurseInCharge,
        requiresMedsCompetent: slot.requiresMedsCompetent,
        breakDurationMinutes: shift.breakDurationMinutes ?? 0,
        isBreakPaid: shift.isBreakPaid ?? false,
        isSleepIn: shift.isSleepIn || shift.shiftCategory === "SleepIn",
        residentIds:
          slot.assignedResidentIds.length > 0
            ? slot.assignedResidentIds
            : shift.targetResidentIds ?? [],
      });
      setPrecheck(res);
    } catch {
      setPrecheck(null);
    }
  };

  const hasHardBlocks = (precheck?.hardBlocks.length ?? 0) > 0;
  const needsOverride =
    serverNeedsOverride || Boolean(precheck?.requiresOverrideReason);

  const handleAssign = async () => {
    if (!selectedUserId || isLocked) return;
    if (needsOverride && overrideReason.trim().length < 3) {
      toast({
        variant: "destructive",
        title: "Override Reason Required",
        description: "Provide an audited compliance override reason.",
      });
      return;
    }
    try {
      await assignMutation.mutateAsync({
        slotId: slot.id,
        data: {
          userId: selectedUserId,
          overrideReason: overrideReason.trim() || undefined,
        },
      });
      toast({
        title: "Staff Assigned",
        description: `${selectedStaff?.fullName ?? "Staff"} assigned to ${slot.operationalRole}.`,
      });
      onOpenChange(false);
    } catch (err) {
      const parsed = extractRotaApiError(err);
      if (parsed.code === "COMPLIANCE_OVERRIDE_REQUIRED") {
        setServerNeedsOverride(true);
      }
      toast({
        variant: "destructive",
        title: "Assignment Blocked",
        description: parsed.message,
      });
    }
  };

  const handleBroadcast = async (channel: "InternalPool" | "BankPool") => {
    try {
      await broadcastMutation.mutateAsync({ slotId: slot.id, channel });
      toast({
        title: "Slot Broadcast",
        description: `Sent to eligible ${channel === "BankPool" ? "Bank" : "Internal"} staff.`,
      });
      onOpenChange(false);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Broadcast Failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  const handleReopen = async () => {
    try {
      await reopenMutation.mutateAsync(slot.id);
      toast({
        title: "Slot Reopened",
        description: `${slot.operationalRole} slot is now Open.`,
      });
      onOpenChange(false);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Reopen Failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="font-sans">
        <DialogHeader>
          <DialogTitle className="text-slate-900">
            Manage Slot — {slot.operationalRole}
          </DialogTitle>
          <DialogDescription>
            {getShiftUkDateKey(shift)} ·{" "}
            {formatShiftUkTimeRange(shift.startTime, shift.endTime)}
            {shift.wing?.name ? ` · ${shift.wing.name}` : ""} · Current status:{" "}
            {slot.slotStatus}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">
              Assign Internal / Bank Staff
            </Label>
            <Select
              disabled={isLocked}
              value={selectedUserId}
              onValueChange={handleStaffChange}
            >
              <SelectTrigger className="rounded-xl bg-white">
                <SelectValue placeholder="Choose a staff member..." />
              </SelectTrigger>
              <SelectContent className="bg-white">
                {staffList.map((st) => (
                  <SelectItem key={st.id} value={st.id}>
                    {st.fullName} ({getStaffOperationalRoleLabel(st)}
                    {st.nmcPin ? ` · NMC ${st.nmcPin}` : ""}
                    {st.isBankStaff ? " · Bank" : ""})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedStaff && (
            <CompliancePrecheckPanel
              staffName={selectedStaff.fullName}
              result={precheck}
              isChecking={precheckMutation.isPending}
            />
          )}

          {needsOverride && !hasHardBlocks && (
            <div className="space-y-1">
              <Label required className="text-md font-bold text-slate-800">
                Audited Compliance Override Reason
              </Label>
              <Textarea
                rows={2}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Explain risk mitigation & manager approval..."
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isLocked || broadcastMutation.isPending}
              onClick={() => handleBroadcast("InternalPool")}
              className="rounded-xl gap-1.5"
            >
              <Megaphone className="size-3.5" /> Broadcast Branch
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isLocked || broadcastMutation.isPending}
              onClick={() => handleBroadcast("BankPool")}
              className="rounded-xl gap-1.5"
            >
              <Megaphone className="size-3.5" /> Broadcast Bank
            </Button>
            {canManageAgency && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLocked}
                onClick={() => {
                  onOpenChange(false);
                  onOpenAgencyModal(shift, slot);
                }}
                className="rounded-xl gap-1.5 text-indigo-700 border-indigo-200"
              >
                <Building2 className="size-3.5" /> Book External Agency
              </Button>
            )}
            {(slot.slotStatus === "Assigned" ||
              slot.slotStatus === "AgencyBooked") && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLocked || reopenMutation.isPending}
                onClick={handleReopen}
                className="rounded-xl gap-1.5 text-rose-700 border-rose-200"
              >
                <RotateCcw className="size-3.5" /> Unassign &amp; Reopen
              </Button>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button
            type="button"
            size="lg"
            variant="primary"
            disabled={
              isLocked ||
              !selectedUserId ||
              hasHardBlocks ||
              assignMutation.isPending
            }
            onClick={handleAssign}
            className="gap-1.5"
          >
            <UserCheck className="size-4" />
            {assignMutation.isPending ? "Assigning..." : "Assign Staff"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
