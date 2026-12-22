"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getUkWallClockParts,
  resolveShiftWindowUtc,
  toUkDateKey,
  type ComplianceEvaluationResult,
  type ShiftBand,
  type ShiftCategory,
} from "@repo/rota-engine";
import { useToast } from "@repo/ui/hooks";
import {
  useCreateShiftMutation,
  useDeleteShiftMutation,
  usePrecheckShiftComplianceMutation,
  useUpdateShiftMutation,
} from "../../../../../../lib/queries/shifts";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { EditableSlotDraft } from "./ShiftSlotsEditor";
import { extractRotaApiError } from "./rotaWorkspaceUtils";
import {
  buildInitialSlots,
  buildShiftMutationPayload,
  pad2,
  type UnifiedShiftEditorPrefill,
} from "./unifiedShiftSlot.util";

interface UseUnifiedShiftSlotFormArgs {
  open: boolean;
  branchId?: string;
  editingShift?: Shift | null;
  prefill?: UnifiedShiftEditorPrefill | null;
  defaultRole: string;
  defaultBreakMinutes: number;
  defaultBreaksPaid: boolean;
  onClose: () => void;
}

export function useUnifiedShiftSlotForm({
  open,
  branchId,
  editingShift,
  prefill,
  defaultRole,
  defaultBreakMinutes,
  defaultBreaksPaid,
  onClose,
}: UseUnifiedShiftSlotFormArgs) {
  const { toast } = useToast();
  const createShift = useCreateShiftMutation();
  const updateShift = useUpdateShiftMutation();
  const deleteShift = useDeleteShiftMutation();
  const precheckMutation = usePrecheckShiftComplianceMutation();
  const runPrecheckApi = precheckMutation.mutateAsync;

  const [ukDateKey, setUkDateKey] = useState(toUkDateKey(new Date()));
  const [startHHMM, setStartHHMM] = useState("08:00");
  const [endHHMM, setEndHHMM] = useState("20:00");
  const [shiftCategory, setShiftCategory] =
    useState<ShiftCategory>("SharedCore");
  const [shiftBand, setShiftBand] = useState<ShiftBand>("LongDay");
  const [wingId, setWingId] = useState("none");
  const [schemeId, setSchemeId] = useState("none");
  const [selectedResidentIds, setSelectedResidentIds] = useState<string[]>([]);
  const [breakMins, setBreakMins] = useState(String(defaultBreakMinutes));
  const [isBreakPaid, setIsBreakPaid] = useState(defaultBreaksPaid);
  const [status, setStatus] = useState<"Draft" | "Published">("Draft");
  const [notes, setNotes] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [serverRequiresOverride, setServerRequiresOverride] = useState(false);
  const [slots, setSlots] = useState<EditableSlotDraft[]>([]);
  const [prechecks, setPrechecks] = useState<
    Record<string, ComplianceEvaluationResult>
  >({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setPrechecks({});
    setOverrideReason("");
    setServerRequiresOverride(false);
    if (editingShift) {
      const sp = getUkWallClockParts(editingShift.startTime);
      const ep = getUkWallClockParts(editingShift.endTime);
      setUkDateKey(toUkDateKey(editingShift.startTime));
      setStartHHMM(`${pad2(sp.hour)}:${pad2(sp.minute)}`);
      setEndHHMM(`${pad2(ep.hour)}:${pad2(ep.minute)}`);
      setShiftCategory(editingShift.shiftCategory ?? "SharedCore");
      setShiftBand(editingShift.shiftBand ?? "LongDay");
      setWingId(editingShift.wingId ?? "none");
      setSchemeId(editingShift.schemeId ?? "none");
      setSelectedResidentIds(editingShift.targetResidentIds ?? []);
      setBreakMins(
        String(editingShift.breakDurationMinutes ?? defaultBreakMinutes),
      );
      setIsBreakPaid(Boolean(editingShift.isBreakPaid));
      setStatus(editingShift.status === "Published" ? "Published" : "Draft");
      setNotes(editingShift.notes ?? "");
      setSlots(buildInitialSlots(editingShift, null, defaultRole));
    } else {
      setUkDateKey(prefill?.dateStr || toUkDateKey(new Date()));
      setStartHHMM(prefill?.shiftBand === "Night" ? "20:00" : "08:00");
      setEndHHMM(prefill?.shiftBand === "Night" ? "08:00" : "20:00");
      setShiftCategory(prefill?.shiftCategory ?? "SharedCore");
      setShiftBand(prefill?.shiftBand ?? "LongDay");
      setWingId(prefill?.wingId ?? "none");
      setSchemeId("none");
      setSelectedResidentIds(prefill?.residentId ? [prefill.residentId] : []);
      setBreakMins(String(defaultBreakMinutes));
      setIsBreakPaid(defaultBreaksPaid);
      setStatus("Draft");
      setNotes("");
      setSlots(buildInitialSlots(null, prefill, defaultRole));
    }
  }, [
    open,
    editingShift,
    prefill,
    defaultRole,
    defaultBreakMinutes,
    defaultBreaksPaid,
  ]);

  const runPrecheckForSlot = useCallback(
    async (slotKey: string, userId: string, slot: EditableSlotDraft) => {
      if (!userId) {
        setPrechecks((prev) => {
          const next = { ...prev };
          delete next[slotKey];
          return next;
        });
        return;
      }
      try {
        const win = resolveShiftWindowUtc(ukDateKey, startHHMM, endHHMM);
        const res = await runPrecheckApi({
          branchId,
          userId,
          shiftId: editingShift?.id,
          startTime: win.startTime.toISOString(),
          endTime: win.endTime.toISOString(),
          shiftCategory,
          operationalRole: slot.operationalRole,
          requiresNmcPin: slot.requiresNmcPin || slot.isNurseInCharge,
          requiresMedsCompetent: slot.requiresMedsCompetent,
          breakDurationMinutes: Number(breakMins) || 0,
          isBreakPaid,
          isSleepIn: shiftCategory === "SleepIn",
          residentIds: selectedResidentIds,
        });
        setPrechecks((prev) => ({ ...prev, [slotKey]: res }));
      } catch {
        // Authoritative compliance runs on submit
      }
    },
    [
      branchId,
      breakMins,
      editingShift?.id,
      endHHMM,
      isBreakPaid,
      runPrecheckApi,
      selectedResidentIds,
      shiftCategory,
      startHHMM,
      ukDateKey,
    ],
  );

  // Re-run prechecks for assigned slots when timing, category, or residents change (and on initial prefill)
  const assignedSig = slots
    .map(
      (s) =>
        `${s.key}:${s.assignedUserId}:${s.operationalRole}:${s.requiresNmcPin}:${s.isNurseInCharge}:${s.requiresMedsCompetent}`,
    )
    .join("|");

  useEffect(() => {
    if (!open || !ukDateKey || !startHHMM || !endHHMM) return;
    const assigned = slots.filter((s) => Boolean(s.assignedUserId));
    if (assigned.length === 0) return;
    const timer = setTimeout(() => {
      assigned.forEach((sl) => {
        void runPrecheckForSlot(sl.key, sl.assignedUserId, sl);
      });
    }, 150);
    return () => clearTimeout(timer);
  }, [open, assignedSig, runPrecheckForSlot]);

  const hasHardBlocks = Object.values(prechecks).some(
    (r) => r.hardBlocks.length > 0,
  );
  const needsOverride =
    serverRequiresOverride ||
    Object.values(prechecks).some((r) => r.requiresOverrideReason);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsOverride && overrideReason.trim().length < 3) {
      setFormError("Please enter an audited compliance override reason.");
      return;
    }
    setFormError(null);
    try {
      const payload = buildShiftMutationPayload({
        branchId,
        ukDateKey,
        startHHMM,
        endHHMM,
        shiftCategory,
        shiftBand,
        wingId,
        schemeId,
        selectedResidentIds,
        breakMins,
        isBreakPaid,
        status,
        notes,
        overrideReason,
        slots,
      });
      if (editingShift) {
        await updateShift.mutateAsync({ id: editingShift.id, ...payload });
        toast({ title: "Shift Updated" });
      } else {
        await createShift.mutateAsync(payload);
        toast({ title: "Shift Created" });
      }
      onClose();
    } catch (err) {
      const parsed = extractRotaApiError(err);
      if (parsed.code === "COMPLIANCE_OVERRIDE_REQUIRED") {
        setServerRequiresOverride(true);
      }
      setFormError(parsed.message);
    }
  };

  const handleDelete = async () => {
    if (!editingShift) return;
    try {
      await deleteShift.mutateAsync(editingShift.id);
      toast({ title: "Shift Deleted" });
      onClose();
    } catch (err) {
      setFormError(extractRotaApiError(err).message);
    }
  };

  const toggleResident = (id: string) =>
    setSelectedResidentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  return {
    ukDateKey, setUkDateKey, startHHMM, setStartHHMM, endHHMM, setEndHHMM,
    shiftCategory, setShiftCategory, shiftBand, setShiftBand,
    wingId, setWingId, schemeId, setSchemeId,
    selectedResidentIds, toggleResident, breakMins, setBreakMins,
    isBreakPaid, setIsBreakPaid, status, setStatus,
    notes, setNotes, overrideReason, setOverrideReason,
    slots, setSlots, prechecks, formError,
    hasHardBlocks, needsOverride, runPrecheckForSlot, handleSubmit, handleDelete,
    isSaving: createShift.isPending || updateShift.isPending,
    isDeleting: deleteShift.isPending,
    isCheckingCompliance: precheckMutation.isPending,
  };
}
