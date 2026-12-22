"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { OperationalRoleDefinition, SlotStatus } from "@repo/rota-engine";
import {
  Badge,
  Button,
  Checkbox,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from "@repo/ui/components/ui";
import type { StaffMember } from "../../../../../../lib/types/staff";
import { getStaffOperationalRoleLabel } from "./rotaWorkspaceUtils";

export interface EditableSlotDraft {
  key: string;
  id?: string;
  slotStatus?: SlotStatus;
  agencyWorkerName?: string | null;
  operationalRole: string;
  assignedUserId: string;
  isNurseInCharge: boolean;
  isShiftLeader: boolean;
  isSupernumerary: boolean;
  requiresNmcPin: boolean;
  requiresMedsCompetent: boolean;
}

interface ShiftSlotsEditorProps {
  slots: EditableSlotDraft[];
  onChange: (next: EditableSlotDraft[]) => void;
  availableRoles: readonly OperationalRoleDefinition[];
  staffList: StaffMember[];
  onStaffSelected?: (slotKey: string, userId: string, slot: EditableSlotDraft) => void;
}

export function ShiftSlotsEditor({
  slots,
  onChange,
  availableRoles,
  staffList,
  onStaffSelected,
}: ShiftSlotsEditorProps): React.JSX.Element {
  const defaultRole = availableRoles[0]?.code ?? "SupportWorker";

  const addSlot = () => {
    const roleDef = availableRoles[0];
    onChange([
      ...slots,
      {
        key: `slot-${Date.now()}-${slots.length}`,
        operationalRole: defaultRole,
        assignedUserId: "",
        isNurseInCharge: roleDef?.defaultIsNurseInCharge ?? false,
        isShiftLeader: roleDef?.defaultIsShiftLeader ?? false,
        isSupernumerary: false,
        requiresNmcPin: roleDef?.defaultRequiresNmcPin ?? false,
        requiresMedsCompetent: roleDef?.defaultRequiresMedsCompetent ?? false,
      },
    ]);
  };

  const updateSlot = (key: string, patch: Partial<EditableSlotDraft>) => {
    const next = slots.map((s) => (s.key === key ? { ...s, ...patch } : s));
    onChange(next);
    if (onStaffSelected) {
      const updated = next.find((s) => s.key === key);
      if (updated) {
        onStaffSelected(key, updated.assignedUserId, updated);
      }
    }
  };

  const removeSlot = (key: string) => {
    if (slots.length <= 1) return;
    onChange(slots.filter((s) => s.key !== key));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div>
          <Text size="sm" weight="bold" className="text-slate-900">
            Shift Role Slots ({slots.length})
          </Text>
          <Text size="xs" variant="muted">
            Leave staff unassigned to create an Open slot for bank broadcast or
            agency cover.
          </Text>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={addSlot}
          className="rounded-xl gap-1 text-xs"
        >
          <Plus className="size-3.5" /> Add Role Slot
        </Button>
      </div>

      <div className="space-y-2.5">
        {slots.map((slot, idx) => (
          <div
            key={slot.key}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Text size="xs" weight="bold" className="text-slate-700">
                  Slot #{idx + 1}
                </Text>
                {slot.slotStatus === "AgencyBooked" && !slot.assignedUserId && (
                  <Badge
                    variant="outline"
                    className="text-xs bg-indigo-50 text-indigo-800 border-indigo-200 shadow-none"
                  >
                    Agency: {slot.agencyWorkerName || "Booked"}
                  </Badge>
                )}
                {slot.slotStatus === "Offered" && !slot.assignedUserId && (
                  <Badge
                    variant="outline"
                    className="text-xs bg-amber-50 text-amber-800 border-amber-200 shadow-none"
                  >
                    Offered (Broadcast)
                  </Badge>
                )}
              </div>
              {slots.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => removeSlot(slot.key)}
                  className="h-7 px-2 text-rose-600"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Operational Role
                </Label>
                <Select
                  value={slot.operationalRole}
                  onValueChange={(val) => {
                    const def = availableRoles.find((r) => r.code === val);
                    updateSlot(slot.key, {
                      operationalRole: val,
                      requiresNmcPin: def?.defaultRequiresNmcPin ?? slot.requiresNmcPin,
                      requiresMedsCompetent:
                        def?.defaultRequiresMedsCompetent ??
                        slot.requiresMedsCompetent,
                      isNurseInCharge:
                        def?.defaultIsNurseInCharge ?? slot.isNurseInCharge,
                      isShiftLeader:
                        def?.defaultIsShiftLeader ?? slot.isShiftLeader,
                    });
                  }}
                >
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    {availableRoles.map((r) => (
                      <SelectItem key={r.code} value={r.code}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Assigned Staff
                </Label>
                <Select
                  value={slot.assignedUserId || "__open__"}
                  onValueChange={(val) =>
                    updateSlot(slot.key, {
                      assignedUserId: val === "__open__" ? "" : val,
                    })
                  }
                >
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue placeholder="Open (Unassigned)" />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    <SelectItem value="__open__">
                      Open Slot (Unassigned)
                    </SelectItem>
                    {staffList.map((st) => (
                      <SelectItem key={st.id} value={st.id}>
                        {st.fullName} ({getStaffOperationalRoleLabel(st)}
                        {st.nmcPin ? ` · RN` : ""}
                        {st.isBankStaff ? " · Bank" : ""})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-0.5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <Checkbox
                  checked={slot.isNurseInCharge}
                  onCheckedChange={(v) => {
                    const checked = Boolean(v);
                    updateSlot(slot.key, {
                      isNurseInCharge: checked,
                      requiresNmcPin: checked ? true : slot.requiresNmcPin,
                    });
                  }}
                />
                Nurse-in-Charge
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <Checkbox
                  checked={slot.isShiftLeader}
                  onCheckedChange={(v) =>
                    updateSlot(slot.key, { isShiftLeader: Boolean(v) })
                  }
                />
                Shift Leader
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <Checkbox
                  checked={slot.requiresNmcPin}
                  onCheckedChange={(v) =>
                    updateSlot(slot.key, { requiresNmcPin: Boolean(v) })
                  }
                />
                Requires NMC PIN
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <Checkbox
                  checked={slot.requiresMedsCompetent}
                  onCheckedChange={(v) =>
                    updateSlot(slot.key, { requiresMedsCompetent: Boolean(v) })
                  }
                />
                Meds Competent
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <Checkbox
                  checked={slot.isSupernumerary}
                  onCheckedChange={(v) =>
                    updateSlot(slot.key, { isSupernumerary: Boolean(v) })
                  }
                />
                Supernumerary
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
