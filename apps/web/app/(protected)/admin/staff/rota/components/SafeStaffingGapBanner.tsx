"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
} from "lucide-react";
import type { SafeStaffingEvaluationResult } from "@repo/rota-engine";
import { Badge, Button, Text } from "@repo/ui/components/ui";

interface SafeStaffingGapBannerProps {
  evaluation?: SafeStaffingEvaluationResult;
  isLoading?: boolean;
  onInspectCoverage?: () => void;
  onOpenAgencyBoard?: () => void;
}

export function SafeStaffingGapBanner({
  evaluation,
  isLoading,
  onInspectCoverage,
  onOpenAgencyBoard,
}: SafeStaffingGapBannerProps): React.JSX.Element | null {
  const [expanded, setExpanded] = useState(false);

  if (isLoading || !evaluation) return null;

  if (evaluation.totalGaps === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="size-4 text-emerald-700 shrink-0" />
          <Text size="sm" weight="semibold" className="text-emerald-900">
            Safe-staffing blueprints met across this period (0 shortfalls).
          </Text>
        </div>
        <Badge
          variant="outline"
          className="bg-white text-emerald-800 border-emerald-200 text-xs shadow-none"
        >
          CQC Reg 18 Compliant
        </Badge>
      </div>
    );
  }

  const hasCritical = evaluation.criticalGaps > 0;
  const containerClass = hasCritical
    ? "border-rose-200 bg-rose-50/80"
    : "border-amber-200 bg-amber-50/80";
  const textClass = hasCritical ? "text-rose-900" : "text-amber-900";
  const Icon = hasCritical ? ShieldAlert : AlertTriangle;

  const previewGaps = expanded
    ? evaluation.gaps.slice(0, 20)
    : evaluation.gaps.slice(0, 3);

  return (
    <div className={`rounded-2xl border px-4 py-3 space-y-2.5 ${containerClass}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon
            className={`size-4 shrink-0 ${hasCritical ? "text-rose-700" : "text-amber-700"}`}
          />
          <Text size="sm" weight="bold" className={textClass}>
            {evaluation.totalGaps} safe-staffing{" "}
            {evaluation.totalGaps === 1 ? "gap" : "gaps"} detected
            {evaluation.criticalGaps > 0
              ? ` (${evaluation.criticalGaps} critical RN / clinical cover)`
              : ""}
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onInspectCoverage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onInspectCoverage}
              className="h-7 rounded-lg bg-white text-xs"
            >
              Inspect Coverage
            </Button>
          )}
          {onOpenAgencyBoard && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenAgencyBoard}
              className="h-7 rounded-lg bg-white text-xs"
            >
              Open / Agency Board
            </Button>
          )}
          {evaluation.gaps.length > 3 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setExpanded((v) => !v)}
              className="h-7 rounded-lg text-xs gap-1"
            >
              {expanded ? (
                <>
                  Hide <ChevronUp className="size-3.5" />
                </>
              ) : (
                <>
                  Show all ({evaluation.gaps.length}){" "}
                  <ChevronDown className="size-3.5" />
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      <ul className="space-y-1 pl-6 list-disc text-xs text-slate-700">
        {previewGaps.map((gap, idx) => (
          <li key={`${gap.ruleId}-${gap.ukDateKey}-${idx}`}>
            <span className="font-semibold text-slate-900">
              {gap.ukDateKey} ({gap.shiftBand}
              {gap.wingName ? ` · ${gap.wingName}` : ""}):
            </span>{" "}
            {gap.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
