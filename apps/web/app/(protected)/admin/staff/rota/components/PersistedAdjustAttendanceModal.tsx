"use client";

import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";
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
import { useAdjustAttendanceLogMutation } from "../../../../../../lib/queries/shifts";
import type { AttendanceLogItem } from "../../../../../../lib/types/rota";
import { extractRotaApiError } from "./rotaWorkspaceUtils";

interface PersistedAdjustAttendanceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  log: AttendanceLogItem | null;
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PersistedAdjustAttendanceModal({
  open,
  onOpenChange,
  log,
}: PersistedAdjustAttendanceModalProps): React.JSX.Element {
  const { toast } = useToast();
  const adjustMutation = useAdjustAttendanceLogMutation();

  const [adjustedStart, setAdjustedStart] = useState("");
  const [adjustedEnd, setAdjustedEnd] = useState("");
  const [adjustedBreak, setAdjustedBreak] = useState("");
  const [disturbedMins, setDisturbedMins] = useState("0");
  const [disturbedNotes, setDisturbedNotes] = useState("");
  const [status, setStatus] = useState<"Pending" | "Approved" | "Disputed" | "Locked">(
    "Approved",
  );
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open && log) {
      setAdjustedStart(toDatetimeLocalValue(log.effectiveStartTime));
      setAdjustedEnd(toDatetimeLocalValue(log.effectiveEndTime));
      setAdjustedBreak(
        log.adjustedBreakMinutes != null
          ? String(log.adjustedBreakMinutes)
          : String(log.shift.breakDurationMinutes ?? 0),
      );
      setDisturbedMins(String(log.disturbedSleepMinutes ?? 0));
      setDisturbedNotes(log.disturbedSleepNotes ?? "");
      setStatus(log.attendanceStatus ?? "Pending");
      setReason(log.adjustmentReason ?? "");
      setFormError(null);
    }
  }, [open, log]);

  if (!log) return <></>;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setFormError("An audited adjustment reason (min 3 chars) is required.");
      return;
    }
    setFormError(null);
    try {
      await adjustMutation.mutateAsync({
        logId: log.id,
        data: {
          adjustedStartTime: adjustedStart
            ? new Date(adjustedStart).toISOString()
            : null,
          adjustedEndTime: adjustedEnd
            ? new Date(adjustedEnd).toISOString()
            : null,
          adjustedBreakMinutes:
            adjustedBreak.trim() !== "" ? Number(adjustedBreak) : null,
          disturbedSleepMinutes: Number(disturbedMins) || 0,
          disturbedSleepNotes: disturbedNotes.trim() || null,
          attendanceStatus: status,
          adjustmentReason: reason.trim(),
        },
      });
      toast({
        title: "Attendance Saved",
        description: `Persisted attendance adjustment for ${log.user.fullName}.`,
      });
      onOpenChange(false);
    } catch (err) {
      setFormError(extractRotaApiError(err).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="font-sans">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <Clock className="size-5 text-emerald-700" />
            Adjust Attendance — {log.user.fullName}
          </DialogTitle>
          <DialogDescription>
            Adjustments are persisted to the database and recorded in the audit
            trail.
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
                Adjusted Start Time
              </Label>
              <Input
                type="datetime-local"
                value={adjustedStart}
                onChange={(e) => setAdjustedStart(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Adjusted End Time
              </Label>
              <Input
                type="datetime-local"
                value={adjustedEnd}
                onChange={(e) => setAdjustedEnd(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Break Minutes
              </Label>
              <Input
                type="number"
                min={0}
                max={480}
                value={adjustedBreak}
                onChange={(e) => setAdjustedBreak(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Disturbed Sleep-In (minutes)
              </Label>
              <Input
                type="number"
                min={0}
                max={1440}
                value={disturbedMins}
                onChange={(e) => setDisturbedMins(e.target.value)}
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <Label className="text-md font-bold text-slate-800">
                Attendance Approval Status
              </Label>
              <Select
                value={status}
                onValueChange={(v) =>
                  setStatus(v as "Pending" | "Approved" | "Disputed" | "Locked")
                }
              >
                <SelectTrigger className="rounded-xl bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-white">
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Approved">Approved</SelectItem>
                  <SelectItem value="Disputed">Disputed</SelectItem>
                  <SelectItem value="Locked">Locked</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">
              Disturbed Sleep-In Notes
            </Label>
            <Input
              value={disturbedNotes}
              onChange={(e) => setDisturbedNotes(e.target.value)}
              placeholder="e.g. Woken 02:15–03:00 to support resident distress."
            />
          </div>

          <div className="space-y-1">
            <Label required className="text-md font-bold text-slate-800">
              Mandatory Adjustment Reason
            </Label>
            <Textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Staff forgot to clock out after completing clinical handover."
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
              disabled={adjustMutation.isPending}
            >
              {adjustMutation.isPending ? "Saving..." : "Save Persisted Adjustment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
