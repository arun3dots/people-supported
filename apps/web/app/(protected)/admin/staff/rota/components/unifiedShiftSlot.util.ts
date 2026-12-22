import {
  resolveShiftWindowUtc,
  type ShiftBand,
  type ShiftCategory,
} from "@repo/rota-engine";
import type { CreateShiftDTO } from "@repo/schema";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { EditableSlotDraft } from "./ShiftSlotsEditor";

export interface UnifiedShiftEditorPrefill {
  dateStr?: string;
  staffId?: string;
  wingId?: string;
  residentId?: string;
  shiftCategory?: ShiftCategory;
  shiftBand?: ShiftBand;
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function buildInitialSlots(
  editingShift: Shift | null | undefined,
  prefill: UnifiedShiftEditorPrefill | null | undefined,
  defaultRole: string,
): EditableSlotDraft[] {
  if (editingShift?.slots && editingShift.slots.length > 0) {
    return editingShift.slots.map((sl, i) => ({
      key: sl.id || `slot-${i}`,
      id: sl.id,
      slotStatus: sl.slotStatus,
      agencyWorkerName: sl.agencyBookings?.[0]?.workerName ?? null,
      operationalRole: sl.operationalRole,
      assignedUserId: sl.assignedUserId ?? "",
      isNurseInCharge: sl.isNurseInCharge,
      isShiftLeader: sl.isShiftLeader,
      isSupernumerary: sl.isSupernumerary,
      requiresNmcPin: sl.requiresNmcPin,
      requiresMedsCompetent: sl.requiresMedsCompetent,
    }));
  }
  const count = prefill?.shiftCategory === "TwoToOne" ? 2 : 1;
  return Array.from({ length: count }, (_, idx) => ({
    key: `new-${idx}`,
    operationalRole: defaultRole,
    assignedUserId: idx === 0 ? prefill?.staffId ?? "" : "",
    isNurseInCharge: defaultRole === "NurseInCharge",
    isShiftLeader: defaultRole === "ShiftLeader",
    isSupernumerary: false,
    requiresNmcPin:
      defaultRole === "RegisteredNurse" || defaultRole === "NurseInCharge",
    requiresMedsCompetent: defaultRole === "MedsLead",
  }));
}

export function buildShiftMutationPayload(params: {
  branchId?: string;
  ukDateKey: string;
  startHHMM: string;
  endHHMM: string;
  shiftCategory: ShiftCategory;
  shiftBand: ShiftBand;
  wingId: string;
  schemeId: string;
  selectedResidentIds: string[];
  breakMins: string;
  isBreakPaid: boolean;
  status: "Draft" | "Published";
  notes: string;
  overrideReason: string;
  slots: EditableSlotDraft[];
}): CreateShiftDTO {
  const win = resolveShiftWindowUtc(
    params.ukDateKey,
    params.startHHMM,
    params.endHHMM,
  );
  const cleanSlots = params.slots.map((sl, index) => ({
    id: sl.id,
    operationalRole: sl.operationalRole,
    slotIndex: index + 1,
    slotStatus: sl.assignedUserId
      ? ("Assigned" as const)
      : sl.slotStatus === "AgencyBooked" || sl.slotStatus === "Offered"
        ? sl.slotStatus
        : ("Open" as const),
    isNurseInCharge: sl.isNurseInCharge,
    isShiftLeader: sl.isShiftLeader,
    isSupernumerary: sl.isSupernumerary,
    requiresNmcPin: sl.requiresNmcPin,
    requiresMedsCompetent: sl.requiresMedsCompetent,
    assignedUserId: sl.assignedUserId || null,
    assignedResidentIds: params.selectedResidentIds,
    overrideReason: params.overrideReason.trim() || null,
  }));

  return {
    ...(params.branchId ? { branchId: params.branchId } : {}),
    startTime: win.startTime.toISOString(),
    endTime: win.endTime.toISOString(),
    shiftCategory: params.shiftCategory,
    shiftBand: params.shiftBand,
    wingId: params.wingId !== "none" ? params.wingId : null,
    schemeId: params.schemeId !== "none" ? params.schemeId : null,
    targetResidentIds: params.selectedResidentIds,
    residentIds: params.selectedResidentIds,
    breakDurationMinutes: Number(params.breakMins) || 0,
    isBreakPaid: params.isBreakPaid,
    isSleepIn: params.shiftCategory === "SleepIn",
    requiredHeadcount: cleanSlots.length,
    status: params.status,
    notes: params.notes.trim() || null,
    overrideReason: params.overrideReason.trim() || null,
    userIds: cleanSlots
      .map((s) => s.assignedUserId)
      .filter((id): id is string => Boolean(id)),
    slots: cleanSlots,
  };
}
