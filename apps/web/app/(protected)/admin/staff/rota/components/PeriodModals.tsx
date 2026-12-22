"use client";

import React, { useState } from "react";
import { AlertTriangle, LockOpen } from "lucide-react";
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

interface PublishGapOverrideModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  weekStartDate: string;
  gapMessages: string[];
  isSubmitting: boolean;
  onConfirm: (overrideReason: string) => Promise<void>;
}

export function PublishGapOverrideModal({
  open,
  onOpenChange,
  weekStartDate,
  gapMessages,
  isSubmitting,
  onConfirm,
}: PublishGapOverrideModalProps): React.JSX.Element {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setError("Please provide an audited reason (at least 3 characters).");
      return;
    }
    setError(null);
    await onConfirm(reason.trim());
    setReason("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="font-sans">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-900">
            <AlertTriangle className="size-5 text-amber-600" />
            Publish Week with Safe-Staffing Gaps
          </DialogTitle>
          <DialogDescription>
            Week starting {weekStartDate} has unresolved safe-staffing gaps.
            Publishing requires an audited override reason.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {gapMessages.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 max-h-40 overflow-y-auto">
              <ul className="list-disc pl-5 space-y-1 text-xs text-amber-900">
                {gapMessages.slice(0, 10).map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-1">
            <Label required className="text-md font-bold text-slate-800">
              Override Justification
            </Label>
            <Textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Agency RN booking confirmed with MedStaff ref #4821; pending final onboarding."
            />
            {error && <p className="text-xs text-rose-600">{error}</p>}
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
              disabled={isSubmitting}
              className="bg-amber-700 hover:bg-amber-800 text-white"
            >
              {isSubmitting ? "Publishing..." : "Publish with Override"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface UnlockPeriodModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  weekStartDate: string;
  isSubmitting: boolean;
  onConfirm: (unlockReason: string) => Promise<void>;
}

export function UnlockPeriodModal({
  open,
  onOpenChange,
  weekStartDate,
  isSubmitting,
  onConfirm,
}: UnlockPeriodModalProps): React.JSX.Element {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setError("An unlock reason (at least 3 characters) is required.");
      return;
    }
    setError(null);
    await onConfirm(reason.trim());
    setReason("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" className="font-sans">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <LockOpen className="size-5 text-emerald-700" />
            Unlock Rota Period ({weekStartDate})
          </DialogTitle>
          <DialogDescription>
            Unlocking re-enables shift edits for this week and records an audit
            entry.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <Label required className="text-md font-bold text-slate-800">
              Reason for Unlocking
            </Label>
            <Textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Emergency sickness cover swap for Thursday night shift."
            />
            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="lg" variant="primary" disabled={isSubmitting}>
              {isSubmitting ? "Unlocking..." : "Unlock Period"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
