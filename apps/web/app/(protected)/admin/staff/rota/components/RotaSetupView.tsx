"use client";

import React, { useState } from "react";
import { Repeat, Settings, ShieldCheck } from "lucide-react";
import { Button } from "@repo/ui/components/ui";
import type {
  BranchRotaPolicyResponse,
  RotaPatternItem,
} from "../../../../../../lib/types/rota";
import { RotaPolicySettingsPanel } from "./RotaPolicySettingsPanel";
import { SafeStaffingRulesPanel } from "./SafeStaffingRulesPanel";
import { RotaPatternsPanel } from "./RotaPatternsPanel";

interface RotaSetupViewProps {
  policyData: BranchRotaPolicyResponse;
  canManagePolicy: boolean;
  onApplyPattern: (pattern: RotaPatternItem) => void;
}

export function RotaSetupView({
  policyData,
  canManagePolicy,
  onApplyPattern,
}: RotaSetupViewProps): React.JSX.Element {
  const [section, setSection] = useState<"policy" | "rules" | "patterns">(
    "policy",
  );

  return (
    <div className="space-y-4 font-sans">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={section === "policy" ? "primary" : "outline"}
          onClick={() => setSection("policy")}
          className="rounded-xl gap-1.5"
        >
          <Settings className="size-4" /> Setting, Geofence &amp; Policy
        </Button>
        <Button
          type="button"
          size="sm"
          variant={section === "rules" ? "primary" : "outline"}
          onClick={() => setSection("rules")}
          className="rounded-xl gap-1.5"
        >
          <ShieldCheck className="size-4" /> Safe-Staffing Blueprints
        </Button>
        <Button
          type="button"
          size="sm"
          variant={section === "patterns" ? "primary" : "outline"}
          onClick={() => setSection("patterns")}
          className="rounded-xl gap-1.5"
        >
          <Repeat className="size-4" /> Rolling 1–4 Week Patterns
        </Button>
      </div>

      {section === "policy" && (
        <RotaPolicySettingsPanel
          policyData={policyData}
          canManagePolicy={canManagePolicy}
        />
      )}
      {section === "rules" && (
        <SafeStaffingRulesPanel
          policyData={policyData}
          canManagePolicy={canManagePolicy}
        />
      )}
      {section === "patterns" && (
        <RotaPatternsPanel
          policyData={policyData}
          canManagePolicy={canManagePolicy}
          onApplyPattern={onApplyPattern}
        />
      )}
    </div>
  );
}
