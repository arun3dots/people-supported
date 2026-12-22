"use client";

import React, { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import {
  COMPLIANCE_RULE_CODES,
  ENFORCEMENT_LEVELS,
  type ComplianceRuleCode,
  type EnforcementLevel,
} from "@repo/rota-engine";
import {
  Button,
  Card,
  Checkbox,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import { useUpdateRotaPolicyMutation } from "../../../../../../lib/queries/shifts";
import type { BranchRotaPolicyResponse } from "../../../../../../lib/types/rota";
import { extractRotaApiError } from "./rotaWorkspaceUtils";

interface RotaComplianceRulesPanelProps {
  policyData: BranchRotaPolicyResponse;
  canManagePolicy: boolean;
}

export function RotaComplianceRulesPanel({
  policyData,
  canManagePolicy,
}: RotaComplianceRulesPanelProps): React.JSX.Element {
  const { toast } = useToast();
  const updatePolicy = useUpdateRotaPolicyMutation();

  const [earlyMins, setEarlyMins] = useState(
    String(policyData.policy.earlyClockInMinutes),
  );
  const [lateMins, setLateMins] = useState(
    String(policyData.policy.lateClockInGraceMinutes),
  );
  const [breakMins, setBreakMins] = useState(
    String(policyData.policy.defaultBreakMinutes),
  );
  const [breaksPaid, setBreaksPaid] = useState(policyData.policy.breaksPaid);
  const [requireGeofence, setRequireGeofence] = useState(
    policyData.policy.requireGeofence,
  );
  const [allowManagerSelfAssign, setAllowManagerSelfAssign] = useState(
    policyData.policy.allowManagerSelfAssign,
  );
  const [ruleOverrides, setRuleOverrides] = useState<
    Partial<Record<ComplianceRuleCode, EnforcementLevel>>
  >(policyData.policy.ruleOverrides ?? {});

  useEffect(() => {
    setEarlyMins(String(policyData.policy.earlyClockInMinutes));
    setLateMins(String(policyData.policy.lateClockInGraceMinutes));
    setBreakMins(String(policyData.policy.defaultBreakMinutes));
    setBreaksPaid(policyData.policy.breaksPaid);
    setRequireGeofence(policyData.policy.requireGeofence);
    setAllowManagerSelfAssign(policyData.policy.allowManagerSelfAssign);
    setRuleOverrides(policyData.policy.ruleOverrides ?? {});
  }, [policyData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updatePolicy.mutateAsync({
        branchId: policyData.branchId,
        earlyClockInMinutes: Number(earlyMins) || 15,
        lateClockInGraceMinutes: Number(lateMins) || 30,
        defaultBreakMinutes: Number(breakMins) || 0,
        breaksPaid,
        requireGeofence,
        allowManagerSelfAssign,
        ruleOverrides,
      });
      toast({
        title: "Rota Policy Saved",
        description: "Clock-in windows and 3-tier compliance policy updated.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Update Failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  return (
    <Card
      variant="white"
      className="p-5 rounded-2xl border-slate-200/80 shadow-xs gap-0"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="size-4 text-emerald-700" />
          <Text size="base" weight="bold" className="text-slate-900">
            Clock-In Windows &amp; 3-Tier Compliance Policy
          </Text>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1">
          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">
              Early Clock-In Window (min)
            </Label>
            <Input
              type="number"
              min={0}
              max={180}
              disabled={!canManagePolicy}
              value={earlyMins}
              onChange={(e) => setEarlyMins(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">
              Late Grace Window (min)
            </Label>
            <Input
              type="number"
              min={0}
              max={240}
              disabled={!canManagePolicy}
              value={lateMins}
              onChange={(e) => setLateMins(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">
              Default Break (min)
            </Label>
            <Input
              type="number"
              min={0}
              max={240}
              disabled={!canManagePolicy}
              value={breakMins}
              onChange={(e) => setBreakMins(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <Checkbox
              disabled={!canManagePolicy}
              checked={breaksPaid}
              onCheckedChange={(v) => setBreaksPaid(Boolean(v))}
            />
            Breaks Paid by Default
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <Checkbox
              disabled={!canManagePolicy}
              checked={requireGeofence}
              onCheckedChange={(v) => setRequireGeofence(Boolean(v))}
            />
            Require Geofence on Clock-In
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <Checkbox
              disabled={!canManagePolicy}
              checked={allowManagerSelfAssign}
              onCheckedChange={(v) => setAllowManagerSelfAssign(Boolean(v))}
            />
            Allow Audited Manager / Clinical Lead Self-Assignment
          </label>
        </div>

        <div className="border-t border-slate-100 pt-3 space-y-2">
          <Text size="sm" weight="bold" className="text-slate-800">
            Compliance Rule Enforcement Overrides
          </Text>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {COMPLIANCE_RULE_CODES.map((code) => {
              const effective =
                ruleOverrides[code] ?? policyData.defaultRuleEnforcement[code];
              return (
                <div
                  key={code}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2"
                >
                  <span className="text-xs font-medium text-slate-700 truncate">
                    {code.replace(/_/g, " ")}
                  </span>
                  <div className="w-40 shrink-0">
                    <Select
                      disabled={!canManagePolicy}
                      value={effective}
                      onValueChange={(v) =>
                        setRuleOverrides((prev) => ({
                          ...prev,
                          [code]: v as EnforcementLevel,
                        }))
                      }
                    >
                      <SelectTrigger className="h-8 rounded-lg bg-white text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-white">
                        {ENFORCEMENT_LEVELS.map((lvl) => (
                          <SelectItem key={lvl} value={lvl}>
                            {lvl}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {canManagePolicy && (
          <div className="flex justify-end">
            <Button
              type="submit"
              size="lg"
              variant="primary"
              disabled={updatePolicy.isPending}
            >
              {updatePolicy.isPending ? "Saving..." : "Save Policy Rules"}
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}
