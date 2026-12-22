"use client";

import React, { useEffect, useState } from "react";
import { Building2, ShieldCheck } from "lucide-react";
import { isRnOperationalRole, isValidNmcPin } from "@repo/rota-engine";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import { useCreateAgencyBookingMutation } from "../../../../../../lib/queries/shifts";
import type { ShiftRoleSlotItem } from "../../../../../../lib/types/rota";
import type { Shift } from "../../../../../../lib/types/shifts";
import {
  extractRotaApiError,
  formatShiftUkTimeRange,
  getShiftUkDateKey,
} from "./rotaWorkspaceUtils";

interface AgencyBookingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shift: Shift | null;
  slot: ShiftRoleSlotItem | null;
}

export function AgencyBookingModal({
  open,
  onOpenChange,
  shift,
  slot,
}: AgencyBookingModalProps): React.JSX.Element {
  const { toast } = useToast();
  const createMutation = useCreateAgencyBookingMutation();

  const [agencyName, setAgencyName] = useState("");
  const [workerName, setWorkerName] = useState("");
  const [workerPhone, setWorkerPhone] = useState("");
  const [nmcPin, setNmcPin] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [bookingRef, setBookingRef] = useState("");
  const [dbsVerified, setDbsVerified] = useState(true);
  const [rtwVerified, setRtwVerified] = useState(true);
  const [complianceNotes, setComplianceNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAgencyName("");
      setWorkerName("");
      setWorkerPhone("");
      setNmcPin("");
      setHourlyRate("");
      setBookingRef("");
      setDbsVerified(true);
      setRtwVerified(true);
      setComplianceNotes("");
      setFormError(null);
    }
  }, [open, slot?.id]);

  if (!shift || !slot) return <></>;

  const requiresNmc =
    slot.requiresNmcPin ||
    slot.isNurseInCharge ||
    isRnOperationalRole(slot.operationalRole);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agencyName.trim() || !workerName.trim()) {
      setFormError("Agency name and worker name are required.");
      return;
    }
    const cleanPin = nmcPin.trim().toUpperCase();
    if (requiresNmc && !isValidNmcPin(cleanPin)) {
      setFormError(
        "A valid UK 8-character NMC PIN (e.g. 14B0231E) is mandatory for RN / Nurse-in-Charge bookings.",
      );
      return;
    }
    setFormError(null);
    try {
      await createMutation.mutateAsync({
        slotId: slot.id,
        data: {
          agencyName: agencyName.trim(),
          workerName: workerName.trim(),
          workerPhone: workerPhone.trim() || null,
          operationalRole: slot.operationalRole,
          nmcPin: cleanPin || null,
          dbsVerified,
          rtwVerified,
          hourlyRate: hourlyRate.trim() ? Number(hourlyRate) : null,
          bookingRef: bookingRef.trim() || null,
          complianceNotes: complianceNotes.trim() || null,
          status: "Confirmed",
        },
      });
      toast({
        title: "Agency Worker Booked",
        description: `${workerName.trim()} (${agencyName.trim()}) confirmed for ${slot.operationalRole}.`,
      });
      onOpenChange(false);
    } catch (err) {
      const parsed = extractRotaApiError(err);
      setFormError(parsed.message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="2xl" className="font-sans max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <Building2 className="size-5 text-indigo-700" />
            Book External Agency Worker
          </DialogTitle>
          <DialogDescription>
            {slot.operationalRole} · {getShiftUkDateKey(shift)} (
            {formatShiftUkTimeRange(shift.startTime, shift.endTime)})
            {shift.wing?.name ? ` · ${shift.wing.name}` : ""}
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
              <Label required className="text-md font-bold text-slate-800">
                Agency Name
              </Label>
              <Input
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                placeholder="e.g. MedStaff UK"
              />
            </div>

            <div className="space-y-1">
              <Label required className="text-md font-bold text-slate-800">
                Worker Full Name
              </Label>
              <Input
                value={workerName}
                onChange={(e) => setWorkerName(e.target.value)}
                placeholder="e.g. Nurse Clara Jenkins"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Worker Phone
              </Label>
              <Input
                value={workerPhone}
                onChange={(e) => setWorkerPhone(e.target.value)}
                placeholder="+44 7700 900123"
              />
            </div>

            <div className="space-y-1">
              <Label
                required={requiresNmc}
                className="text-md font-bold text-slate-800"
              >
                UK NMC PIN {requiresNmc ? "(Mandatory for RN)" : "(Optional)"}
              </Label>
              <Input
                value={nmcPin}
                onChange={(e) => setNmcPin(e.target.value.toUpperCase())}
                placeholder="14B0231E"
                maxLength={8}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Hourly Rate (£)
              </Label>
              <Input
                type="number"
                step="0.5"
                min={0}
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                placeholder="38.00"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Agency Booking Ref
              </Label>
              <Input
                value={bookingRef}
                onChange={(e) => setBookingRef(e.target.value)}
                placeholder="e.g. MS-2026-441"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <ShieldCheck className="size-4 text-emerald-700" />
              Pre-Shift Agency Compliance Profile Checklist
            </div>
            <div className="flex flex-wrap gap-6">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <Checkbox
                  checked={dbsVerified}
                  onCheckedChange={(v) => setDbsVerified(Boolean(v))}
                />
                Enhanced DBS Profile Confirmed
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <Checkbox
                  checked={rtwVerified}
                  onCheckedChange={(v) => setRtwVerified(Boolean(v))}
                />
                Right to Work Verified by Agency
              </label>
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">
              Compliance &amp; Induction Notes
            </Label>
            <Textarea
              rows={2}
              value={complianceNotes}
              onChange={(e) => setComplianceNotes(e.target.value)}
              placeholder="Profile received, fire safety & medication handover briefed..."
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
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? "Booking..." : "Confirm Agency Booking"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
