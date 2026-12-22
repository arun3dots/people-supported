"use client";

import React, { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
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
  useCreateCommissionedBudgetMutation,
  useUpdateCommissionedBudgetMutation,
} from "../../../../../../lib/queries/shifts";
import type { SchemeItem } from "../../../../../../lib/types/facility";
import type { Resident } from "../../../../../../lib/types/resident";
import type { CommissionedHoursBudgetItem } from "../../../../../../lib/types/rota";
import { extractRotaApiError } from "./rotaWorkspaceUtils";

interface CommissionedBudgetModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingBudget: CommissionedHoursBudgetItem | null;
  schemes: SchemeItem[];
  residents: Resident[];
}

export function CommissionedBudgetModal({
  open,
  onOpenChange,
  editingBudget,
  schemes,
  residents,
}: CommissionedBudgetModalProps): React.JSX.Element {
  const { toast } = useToast();
  const createMutation = useCreateCommissionedBudgetMutation();
  const updateMutation = useUpdateCommissionedBudgetMutation();

  const [scope, setScope] = useState<"scheme" | "resident">("scheme");
  const [schemeId, setSchemeId] = useState("");
  const [residentId, setResidentId] = useState("");
  const [commissioningLa, setCommissioningLa] = useState("");
  const [poReference, setPoReference] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [effectiveTo, setEffectiveTo] = useState("");
  const [sharedCore, setSharedCore] = useState("0");
  const [oneToOne, setOneToOne] = useState("0");
  const [twoToOne, setTwoToOne] = useState("0");
  const [sleepIn, setSleepIn] = useState("0");
  const [wakingNight, setWakingNight] = useState("0");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (editingBudget) {
      setScope(editingBudget.residentId ? "resident" : "scheme");
      setSchemeId(editingBudget.schemeId ?? "");
      setResidentId(editingBudget.residentId ?? "");
      setCommissioningLa(editingBudget.commissioningLa ?? "");
      setPoReference(editingBudget.poReference ?? "");
      setEffectiveFrom(String(editingBudget.effectiveFrom).slice(0, 10));
      setEffectiveTo(
        editingBudget.effectiveTo
          ? String(editingBudget.effectiveTo).slice(0, 10)
          : "",
      );
      setSharedCore(String(editingBudget.sharedCoreHoursPerWeek));
      setOneToOne(String(editingBudget.oneToOneHoursPerWeek));
      setTwoToOne(String(editingBudget.twoToOneHoursPerWeek));
      setSleepIn(String(editingBudget.sleepInNightsPerWeek));
      setWakingNight(String(editingBudget.wakingNightHoursPerWeek));
      setNotes(editingBudget.notes ?? "");
    } else {
      setScope("scheme");
      setSchemeId(schemes[0]?.id ?? "");
      setResidentId("");
      setCommissioningLa("");
      setPoReference("");
      setEffectiveFrom(new Date().toISOString().slice(0, 10));
      setEffectiveTo("");
      setSharedCore("0");
      setOneToOne("0");
      setTwoToOne("0");
      setSleepIn("0");
      setWakingNight("0");
      setNotes("");
    }
  }, [open, editingBudget, schemes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSchemeId = scope === "scheme" ? schemeId || null : null;
    const targetResidentId = scope === "resident" ? residentId || null : null;
    if (!targetSchemeId && !targetResidentId) {
      setFormError("Select a Scheme or Resident for this budget.");
      return;
    }
    setFormError(null);
    const payload = {
      schemeId: targetSchemeId,
      residentId: targetResidentId,
      commissioningLa: commissioningLa.trim() || null,
      poReference: poReference.trim() || null,
      effectiveFrom,
      effectiveTo: effectiveTo || null,
      sharedCoreHoursPerWeek: Number(sharedCore) || 0,
      oneToOneHoursPerWeek: Number(oneToOne) || 0,
      twoToOneHoursPerWeek: Number(twoToOne) || 0,
      sleepInNightsPerWeek: Number(sleepIn) || 0,
      wakingNightHoursPerWeek: Number(wakingNight) || 0,
      notes: notes.trim() || null,
    };

    try {
      if (editingBudget) {
        await updateMutation.mutateAsync({ id: editingBudget.id, data: payload });
      } else {
        await createMutation.mutateAsync(payload);
      }
      toast({
        title: editingBudget ? "Budget Updated" : "Budget Created",
        description: "Commissioned hours budget saved.",
      });
      onOpenChange(false);
    } catch (err) {
      setFormError(extractRotaApiError(err).message);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="2xl" className="font-sans max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-slate-900">
            {editingBudget
              ? "Edit Commissioned Hours Budget"
              : "Add Commissioned Hours Budget"}
          </DialogTitle>
          <DialogDescription>
            Define weekly LA commissioned Shared Core, 1:1, 2:1, Sleep-In, and
            Waking Night hours.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Budget Scope
              </Label>
              <Select
                value={scope}
                onValueChange={(v) => setScope(v as "scheme" | "resident")}
              >
                <SelectTrigger className="rounded-xl bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-white">
                  <SelectItem value="scheme">Scheme Level</SelectItem>
                  <SelectItem value="resident">Person Supported Level</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {scope === "scheme" ? (
              <div className="space-y-1">
                <Label required className="text-md font-bold text-slate-800">
                  Scheme
                </Label>
                <Select value={schemeId} onValueChange={setSchemeId}>
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue placeholder="Select scheme" />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    {schemes.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1">
                <Label required className="text-md font-bold text-slate-800">
                  Person Supported
                </Label>
                <Select value={residentId} onValueChange={setResidentId}>
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue placeholder="Select resident" />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    {residents.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Commissioning LA
              </Label>
              <Input
                value={commissioningLa}
                onChange={(e) => setCommissioningLa(e.target.value)}
                placeholder="e.g. City of York Council"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                PO / Contract Reference
              </Label>
              <Input
                value={poReference}
                onChange={(e) => setPoReference(e.target.value)}
                placeholder="e.g. PO-2026-9910"
              />
            </div>

            <div className="space-y-1">
              <Label required className="text-md font-bold text-slate-800">
                Effective From
              </Label>
              <Input
                type="date"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Effective To (Optional)
              </Label>
              <Input
                type="date"
                value={effectiveTo}
                onChange={(e) => setEffectiveTo(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1">
            {(
              [
                ["Shared Core (h/wk)", sharedCore, setSharedCore],
                ["1:1 Support (h/wk)", oneToOne, setOneToOne],
                ["2:1 Support (h/wk)", twoToOne, setTwoToOne],
                ["Sleep-In (nights/wk)", sleepIn, setSleepIn],
                ["Waking Night (h/wk)", wakingNight, setWakingNight],
              ] as const
            ).map(([label, val, setter]) => (
              <div key={label} className="space-y-1">
                <Label className="text-md font-bold text-slate-800">{label}</Label>
                <Input
                  type="number"
                  step="0.5"
                  min={0}
                  value={val}
                  onChange={(e) => setter(e.target.value)}
                />
              </div>
            ))}
          </div>

          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">Notes</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contract notes or review date..."
            />
          </div>

          <DialogFooter className="gap-2">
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
              disabled={isPending}
            >
              {isPending ? "Saving..." : "Save Budget"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
