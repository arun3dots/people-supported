"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  SHIFT_BANDS,
  SHIFT_CATEGORIES,
  type ShiftBand,
  type ShiftCategory,
} from "@repo/rota-engine";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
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
import {
  useCreateSafeStaffingRuleMutation,
  useDeleteSafeStaffingRuleMutation,
  useGetSafeStaffingRulesQuery,
} from "../../../../../../lib/queries/shifts";
import type { BranchRotaPolicyResponse } from "../../../../../../lib/types/rota";
import {
  SHIFT_CATEGORY_LABELS,
  extractRotaApiError,
} from "./rotaWorkspaceUtils";

interface SafeStaffingRulesPanelProps {
  policyData: BranchRotaPolicyResponse;
  canManagePolicy: boolean;
}

export function SafeStaffingRulesPanel({
  policyData,
  canManagePolicy,
}: SafeStaffingRulesPanelProps): React.JSX.Element {
  const { toast } = useToast();
  const { data: rules = [] } = useGetSafeStaffingRulesQuery({
    branchId: policyData.branchId,
  });
  const createRule = useCreateSafeStaffingRuleMutation();
  const deleteRule = useDeleteSafeStaffingRuleMutation();

  const [name, setName] = useState("");
  const [wingId, setWingId] = useState("all");
  const [shiftBand, setShiftBand] = useState<ShiftBand>("Early");
  const [shiftCategory, setShiftCategory] =
    useState<ShiftCategory>("SharedCore");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("20:00");
  const [minStaffCount, setMinStaffCount] = useState("2");
  const [roleCode, setRoleCode] = useState<string>(
    policyData.defaultOperationalRoles[0]?.code ?? "SupportWorker",
  );
  useEffect(() => {
    const valid = policyData.defaultOperationalRoles.some((r) => r.code === roleCode);
    if (!valid && policyData.defaultOperationalRoles[0]) {
      setRoleCode(policyData.defaultOperationalRoles[0].code);
    }
  }, [policyData.defaultOperationalRoles, roleCode]);
  const [roleMinCount, setRoleMinCount] = useState("1");
  const [requiresNmcPin, setRequiresNmcPin] = useState(false);
  const [isNurseInCharge, setIsNurseInCharge] = useState(false);
  const [isShiftLeader, setIsShiftLeader] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await createRule.mutateAsync({
        branchId: policyData.branchId,
        wingId: wingId !== "all" ? wingId : null,
        name: name.trim(),
        shiftBand,
        startTime,
        endTime,
        shiftCategory,
        minStaffCount: Math.max(1, Number(minStaffCount) || 1),
        roleRequirements: [
          {
            operationalRole: roleCode,
            minCount: Math.max(1, Number(roleMinCount) || 1),
            requiresNmcPin,
            isNurseInCharge,
            isShiftLeader,
          },
        ],
        isActive: true,
      });
      setName("");
      toast({
        title: "Safe-Staffing Blueprint Created",
        description: "Live safe-staffing gap checks updated.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Create Failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {canManagePolicy && (
        <Card variant="white" className="p-5 rounded-2xl border-slate-200/80 shadow-xs gap-0">
          <form onSubmit={handleCreate} className="space-y-3">
            <Text size="base" weight="bold" className="text-slate-900">
              Add Safe-Staffing Blueprint
            </Text>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1">
              <div className="space-y-1 sm:col-span-2">
                <Label required className="text-md font-bold text-slate-800">
                  Blueprint Name
                </Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Oak Nursing Wing — Night 24/7 RN Cover"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  {policyData.terminology.locationSingular}
                </Label>
                <Select value={wingId} onValueChange={setWingId}>
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    <SelectItem value="all">Whole Branch</SelectItem>
                    {policyData.wings.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Shift Band
                </Label>
                <Select
                  value={shiftBand}
                  onValueChange={(v) => setShiftBand(v as ShiftBand)}
                >
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    {SHIFT_BANDS.map((b) => (
                      <SelectItem key={b} value={b}>
                        {b}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Category
                </Label>
                <Select
                  value={shiftCategory}
                  onValueChange={(v) => setShiftCategory(v as ShiftCategory)}
                >
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    {SHIFT_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {SHIFT_CATEGORY_LABELS[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Start (HH:mm)
                </Label>
                <Input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  End (HH:mm)
                </Label>
                <Input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Min Total Staff
                </Label>
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={minStaffCount}
                  onChange={(e) => setMinStaffCount(e.target.value)}
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-md font-bold text-slate-800">
                  Primary Required Role
                </Label>
                <Select value={roleCode} onValueChange={setRoleCode}>
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    {policyData.defaultOperationalRoles.map((r) => (
                      <SelectItem key={r.code} value={r.code}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Role Min Count
                </Label>
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={roleMinCount}
                  onChange={(e) => setRoleMinCount(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1">
              {(
                [
                  ["Requires Valid NMC PIN", requiresNmcPin, setRequiresNmcPin],
                  ["Nurse-in-Charge Required", isNurseInCharge, setIsNurseInCharge],
                  ["Shift Leader Required", isShiftLeader, setIsShiftLeader],
                ] as const
              ).map(([label, checked, setter]) => (
                <label
                  key={label}
                  className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(v) => setter(Boolean(v))}
                  />
                  {label}
                </label>
              ))}
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="lg"
                variant="primary"
                disabled={!name.trim() || createRule.isPending}
                className="gap-1.5"
              >
                <Plus className="size-4" />
                {createRule.isPending ? "Saving..." : "Add Safe-Staffing Rule"}
              </Button>
            </div>
          </form>
        </Card>
      )}

        <Card variant="white" className="p-5 rounded-2xl border-slate-200/80 shadow-xs space-y-3 gap-0">
        <Text size="base" weight="bold" className="text-slate-900">
          Active Safe-Staffing Blueprints ({rules.length})
        </Text>
        {rules.length === 0 ? (
          <EmptyState
            title="No safe-staffing rules configured"
            description="Create blueprints above to enable automated CQC Reg 18 gap detection."
          />
        ) : (
          <div className="space-y-2">
            {rules.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Text size="sm" weight="bold" className="text-slate-900">{r.name}</Text>
                    <Badge variant="outline" className="text-xs shadow-none">
                      {r.shiftBand} ({r.startTime}–{r.endTime})
                    </Badge>
                    <Badge variant="outline" className="text-xs bg-emerald-50 text-emerald-800 border-emerald-200 shadow-none">
                      Min {r.minStaffCount} staff
                    </Badge>
                  </div>
                  <Text size="xs" variant="muted">
                    {r.wing?.name || "All wings"} · {(r.roleRequirements ?? []).map((rq) => `${rq.minCount}x ${rq.operationalRole}`).join(", ")}
                  </Text>
                </div>
                {canManagePolicy && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => deleteRule.mutate(r.id)} className="text-rose-600 h-8">
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
