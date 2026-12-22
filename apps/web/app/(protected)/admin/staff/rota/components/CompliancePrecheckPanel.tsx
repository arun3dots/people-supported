"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldX } from "lucide-react";
import type { ComplianceEvaluationResult } from "@repo/rota-engine";
import { Text } from "@repo/ui/components/ui";

interface CompliancePrecheckPanelProps {
  staffName: string;
  result?: ComplianceEvaluationResult | null;
  isChecking?: boolean;
}

export function CompliancePrecheckPanel({
  staffName,
  result,
  isChecking,
}: CompliancePrecheckPanelProps): React.JSX.Element | null {
  if (isChecking) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Checking CQC Reg 18 &amp; UK employment compliance for {staffName}...
      </div>
    );
  }

  if (!result) return null;

  if (
    result.hardBlocks.length === 0 &&
    result.overridesRequired.length === 0 &&
    result.advisories.length === 0
  ) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 flex items-center gap-2 text-xs text-emerald-800">
        <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
        <span>
          <strong>{staffName}</strong> passed all compliance checks.
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {result.hardBlocks.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-1">
          <Text
            size="xs"
            weight="bold"
            className="text-rose-800 flex items-center gap-1.5"
          >
            <ShieldX className="size-4 text-rose-600 shrink-0" />
            Hard Block — {staffName} cannot be assigned
          </Text>
          <ul className="list-disc pl-5 text-xs text-rose-800 space-y-0.5">
            {result.hardBlocks.map((finding, idx) => (
              <li key={`${finding.code}-${idx}`}>{finding.message}</li>
            ))}
          </ul>
        </div>
      )}

      {result.overridesRequired.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1">
          <Text
            size="xs"
            weight="bold"
            className="text-amber-900 flex items-center gap-1.5"
          >
            <AlertTriangle className="size-4 text-amber-600 shrink-0" />
            Override Reason Required — {staffName}
          </Text>
          <ul className="list-disc pl-5 text-xs text-amber-900 space-y-0.5">
            {result.overridesRequired.map((finding, idx) => (
              <li key={`${finding.code}-${idx}`}>{finding.message}</li>
            ))}
          </ul>
        </div>
      )}

      {result.advisories.length > 0 && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 space-y-1">
          <Text
            size="xs"
            weight="bold"
            className="text-sky-900 flex items-center gap-1.5"
          >
            <Info className="size-4 text-sky-600 shrink-0" />
            Advisory Notes — {staffName}
          </Text>
          <ul className="list-disc pl-5 text-xs text-sky-900 space-y-0.5">
            {result.advisories.map((finding, idx) => (
              <li key={`${finding.code}-${idx}`}>{finding.message}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
