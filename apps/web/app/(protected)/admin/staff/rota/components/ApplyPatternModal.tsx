"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Repeat } from "lucide-react";
import {
  Badge,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import {
  useApplyRotaPatternMutation,
  useGetRotaPatternsQuery,
  usePreviewRotaPatternMutation,
} from "../../../../../../lib/queries/shifts";
import type {
  RotaPatternItem,
  RotaPatternPreviewResponse,
} from "../../../../../../lib/types/rota";
import { extractRotaApiError } from "./rotaWorkspaceUtils";

interface ApplyPatternModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId?: string;
  defaultFromDate: string;
  defaultToDate: string;
  initialPattern?: RotaPatternItem | null;
}

export function ApplyPatternModal({
  open,
  onOpenChange,
  branchId,
  defaultFromDate,
  defaultToDate,
  initialPattern,
}: ApplyPatternModalProps): React.JSX.Element {
  const { toast } = useToast();
  const { data: patterns = [] } = useGetRotaPatternsQuery(
    { branchId },
    { enabled: open },
  );
  const previewMutation = usePreviewRotaPatternMutation();
  const applyMutation = useApplyRotaPatternMutation();

  const [patternId, setPatternId] = useState("");
  const [fromDate, setFromDate] = useState(defaultFromDate);
  const [toDate, setToDate] = useState(defaultToDate);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [publishImmediately, setPublishImmediately] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [serverNeedsOverride, setServerNeedsOverride] = useState(false);
  const [preview, setPreview] = useState<RotaPatternPreviewResponse | null>(
    null,
  );

  useEffect(() => {
    if (open) {
      setPatternId(initialPattern?.id ?? patterns[0]?.id ?? "");
      setFromDate(defaultFromDate);
      setToDate(defaultToDate);
      setOverrideReason("");
      setServerNeedsOverride(false);
      setPreview(null);
    }
  }, [open, initialPattern, patterns, defaultFromDate, defaultToDate]);

  const complianceCounts = useMemo(() => {
    const entries = Object.values(preview?.compliancePreview ?? {});
    let hardBlockCount = 0;
    let overrideRequiredCount = 0;
    for (const res of entries) {
      if (res.hardBlocks.length > 0) hardBlockCount++;
      else if (res.requiresOverrideReason) overrideRequiredCount++;
    }
    return { hardBlockCount, overrideRequiredCount };
  }, [preview]);

  const showOverrideInput =
    serverNeedsOverride || complianceCounts.overrideRequiredCount > 0;

  const handlePreview = async () => {
    if (!patternId) return;
    try {
      const res = await previewMutation.mutateAsync({
        id: patternId,
        data: { fromDate, toDate, skipDuplicates, publishImmediately },
      });
      setPreview(res);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Preview failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  const handleApply = async () => {
    if (!patternId) return;
    if (showOverrideInput && overrideReason.trim().length < 3) {
      toast({
        variant: "destructive",
        title: "Override Reason Required",
        description: "Enter an audited compliance override reason (min 3 chars).",
      });
      return;
    }
    try {
      const res = await applyMutation.mutateAsync({
        id: patternId,
        data: {
          fromDate,
          toDate,
          skipDuplicates,
          publishImmediately,
          overrideReason: overrideReason.trim() || undefined,
        },
      });
      const hardBlocked = res.unassignedDueToHardBlock?.length ?? 0;
      toast({
        title: "Rolling Pattern Applied",
        description: `Created ${res.createdShiftsCount} shift(s); skipped ${res.skippedDuplicatesCount} duplicate(s)${hardBlocked > 0 ? `; ${hardBlocked} slot(s) left Open due to hard blocks` : ""}.`,
      });
      onOpenChange(false);
    } catch (err) {
      const parsed = extractRotaApiError(err);
      if (parsed.code === "COMPLIANCE_OVERRIDE_REQUIRED") {
        setServerNeedsOverride(true);
      }
      toast({
        variant: "destructive",
        title: "Apply failed",
        description: parsed.message,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="font-sans">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <Repeat className="size-5 text-emerald-700" />
            Apply Rolling Rota Pattern
          </DialogTitle>
          <DialogDescription>
            Preview DST-safe UK shifts before generating them across your target
            range.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1">
            <Label required className="text-md font-bold text-slate-800">
              Select Pattern
            </Label>
            <Select value={patternId} onValueChange={setPatternId}>
              <SelectTrigger className="rounded-xl bg-white">
                <SelectValue placeholder="Choose a rolling pattern..." />
              </SelectTrigger>
              <SelectContent className="bg-white">
                {patterns.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} ({p.cycleWeeks}w · {p.slots.length} slots)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
            <div className="space-y-1">
              <Label required className="text-md font-bold text-slate-800">
                From Date (UK)
              </Label>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label required className="text-md font-bold text-slate-800">
                To Date (UK)
              </Label>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={skipDuplicates}
                onCheckedChange={(v) => setSkipDuplicates(Boolean(v))}
              />
              Skip Existing Duplicate Shifts
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={publishImmediately}
                onCheckedChange={(v) => setPublishImmediately(Boolean(v))}
              />
              Publish Immediately (otherwise Draft)
            </label>
          </div>

          {preview && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="outline" className="bg-white shadow-none">
                  Shifts: {preview.totalShifts} ({preview.totalSlots} slots)
                </Badge>
                <Badge variant="outline" className="bg-white shadow-none">
                  Duplicates: {preview.duplicateConflictsCount}
                </Badge>
                <Badge
                  variant="outline"
                  className={
                    complianceCounts.hardBlockCount > 0
                      ? "bg-rose-50 text-rose-800 border-rose-200 shadow-none"
                      : "bg-emerald-50 text-emerald-800 border-emerald-200 shadow-none"
                  }
                >
                  Hard Blocks: {complianceCounts.hardBlockCount}
                </Badge>
                <Badge
                  variant="outline"
                  className="bg-amber-50 text-amber-800 border-amber-200 shadow-none"
                >
                  Overrides Needed: {complianceCounts.overrideRequiredCount}
                </Badge>
              </div>
            </div>
          )}

          {showOverrideInput && (
            <div className="space-y-1">
              <Label required className="text-md font-bold text-slate-800">
                Compliance Override Justification
              </Label>
              <Textarea
                rows={2}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Provide manager rationale for pattern compliance overrides..."
              />
            </div>
          )}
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
            type="button"
            variant="outline"
            disabled={!patternId || previewMutation.isPending}
            onClick={handlePreview}
          >
            {previewMutation.isPending ? "Previewing..." : "Dry-Run Preview"}
          </Button>
          <Button
            type="button"
            size="lg"
            variant="primary"
            disabled={!patternId || applyMutation.isPending}
            onClick={handleApply}
          >
            {applyMutation.isPending ? "Applying..." : "Apply Pattern"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
