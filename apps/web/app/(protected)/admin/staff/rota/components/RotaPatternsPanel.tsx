"use client";

import React, { useEffect, useState } from "react";
import { Play, Plus, Trash2 } from "lucide-react";
import type { ShiftCategory } from "@repo/rota-engine";
import {
  Badge,
  Button,
  Card,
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
  useCreateRotaPatternMutation,
  useDeleteRotaPatternMutation,
  useGetRotaPatternsQuery,
} from "../../../../../../lib/queries/shifts";
import type {
  BranchRotaPolicyResponse,
  RotaPatternItem,
} from "../../../../../../lib/types/rota";
import { extractRotaApiError } from "./rotaWorkspaceUtils";

interface RotaPatternsPanelProps {
  policyData: BranchRotaPolicyResponse;
  canManagePolicy: boolean;
  onApplyPattern: (pattern: RotaPatternItem) => void;
}

const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
];

export function RotaPatternsPanel({
  policyData,
  canManagePolicy,
  onApplyPattern,
}: RotaPatternsPanelProps): React.JSX.Element {
  const { toast } = useToast();
  const { data: patterns = [] } = useGetRotaPatternsQuery({
    branchId: policyData.branchId,
  });
  const createPattern = useCreateRotaPatternMutation();
  const deletePattern = useDeleteRotaPatternMutation();

  const [name, setName] = useState("");
  const [cycleWeeks, setCycleWeeks] = useState("2");
  const [wingId, setWingId] = useState("all");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("20:00");
  const [roleCode, setRoleCode] = useState<string>(
    policyData.defaultOperationalRoles[0]?.code ?? "SupportWorker",
  );
  useEffect(() => {
    const valid = policyData.defaultOperationalRoles.some((r) => r.code === roleCode);
    if (!valid && policyData.defaultOperationalRoles[0]) {
      setRoleCode(policyData.defaultOperationalRoles[0].code);
    }
  }, [policyData.defaultOperationalRoles, roleCode]);
  const [requiredCount, setRequiredCount] = useState("2");
  const [selectedDays, setSelectedDays] = useState<number[]>([
    1, 2, 3, 4, 5, 6, 0,
  ]);

  const toggleDay = (dow: number) => {
    setSelectedDays((prev) =>
      prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow],
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selectedDays.length === 0) return;
    const weeks = Math.max(1, Math.min(4, Number(cycleWeeks) || 1));
    const defaultCategory: ShiftCategory =
      policyData.careSetting === "NursingCare"
        ? "NursingFloor"
        : policyData.careSetting === "ResidentialCare"
          ? "ResidentialFloor"
          : "SharedCore";

    const slots = [];
    for (let w = 0; w < weeks; w++) {
      for (const dow of selectedDays) {
        slots.push({
          weekIndex: w,
          dayOfWeek: dow,
          startTime,
          endTime,
          shiftCategory: defaultCategory,
          wingId: wingId !== "all" ? wingId : null,
          residentIds: [],
          operationalRole: roleCode,
          requiredCount: Math.max(1, Number(requiredCount) || 1),
          isNurseInCharge: roleCode === "NurseInCharge",
          isShiftLeader: roleCode === "ShiftLeader",
          requiresNmcPin:
            roleCode === "RegisteredNurse" || roleCode === "NurseInCharge",
          requiresMedsCompetent: roleCode === "MedsLead",
          breakMinutes: policyData.policy.defaultBreakMinutes,
          isBreakPaid: policyData.policy.breaksPaid,
        });
      }
    }

    try {
      await createPattern.mutateAsync({
        branchId: policyData.branchId,
        name: name.trim(),
        cycleWeeks: weeks,
        wingId: wingId !== "all" ? wingId : null,
        isActive: true,
        slots,
      });
      setName("");
      toast({
        title: "Rolling Pattern Saved",
        description: `${weeks}-week template ready to preview and apply.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to create pattern",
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
              Create Rolling 1–4 Week Pattern Template
            </Text>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1">
              <div className="space-y-1">
                <Label required className="text-md font-bold text-slate-800">
                  Pattern Name
                </Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. 2-Week Long Day Floor Rotation"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Cycle Length
                </Label>
                <Select value={cycleWeeks} onValueChange={setCycleWeeks}>
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    <SelectItem value="1">1 Week</SelectItem>
                    <SelectItem value="2">2 Weeks</SelectItem>
                    <SelectItem value="3">3 Weeks</SelectItem>
                    <SelectItem value="4">4 Weeks</SelectItem>
                  </SelectContent>
                </Select>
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
                  Role Slot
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

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">
                    Start
                  </Label>
                  <Input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">
                    End
                  </Label>
                  <Input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Slots per Day
                </Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={requiredCount}
                  onChange={(e) => setRequiredCount(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {WEEKDAYS.map((d) => {
                const active = selectedDays.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => toggleDay(d.value)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                      active
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="lg"
                variant="primary"
                disabled={!name.trim() || createPattern.isPending}
                className="gap-1.5"
              >
                <Plus className="size-4" />
                {createPattern.isPending ? "Saving..." : "Save Rolling Pattern"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card variant="white" className="p-5 rounded-2xl border-slate-200/80 shadow-xs space-y-3 gap-0">
        <Text size="base" weight="bold" className="text-slate-900">
          Saved Rolling Patterns ({patterns.length})
        </Text>
        {patterns.length === 0 ? (
          <EmptyState
            title="No rolling patterns yet"
            description="Create 1–4 week repeating templates above to generate multi-week rotas in seconds."
          />
        ) : (
          <div className="space-y-2">
            {patterns.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Text size="sm" weight="bold" className="text-slate-900">
                      {p.name}
                    </Text>
                    <Badge variant="outline" className="text-xs shadow-none">
                      {p.cycleWeeks}-week cycle · {p.slots.length} slot templates
                    </Badge>
                  </div>
                  <Text size="xs" variant="muted">
                    {p.wing?.name || "Branch-wide"}
                  </Text>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onApplyPattern(p)}
                    className="rounded-lg gap-1 text-xs"
                  >
                    <Play className="size-3.5" /> Preview &amp; Apply
                  </Button>
                  {canManagePolicy && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => deletePattern.mutate(p.id)}
                      className="text-rose-600 h-8"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
