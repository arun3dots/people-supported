"use client";

import React, { useState } from "react";
import { Download, Plus } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import {
  useDeleteCommissionedBudgetMutation,
  useExportSlReconciliationMutation,
  useGetCommissionedBudgetsQuery,
  useGetSlReconciliationQuery,
} from "../../../../../../lib/queries/shifts";
import type { SchemeItem } from "../../../../../../lib/types/facility";
import type { Resident } from "../../../../../../lib/types/resident";
import type { CommissionedHoursBudgetItem } from "../../../../../../lib/types/rota";
import { CommissionedBudgetModal } from "./CommissionedBudgetModal";
import { SlBudgetsCard } from "./SlBudgetsCard";
import { SlReconciliationKpiStrip } from "./SlReconciliationKpiStrip";
import { extractRotaApiError } from "./rotaWorkspaceUtils";

interface SlReconciliationViewProps {
  branchId?: string;
  fromDateKey: string;
  toDateKey: string;
  schemes: SchemeItem[];
  residents: Resident[];
  canManagePolicy: boolean;
}

export function SlReconciliationView({
  branchId,
  fromDateKey,
  toDateKey,
  schemes,
  residents,
  canManagePolicy,
}: SlReconciliationViewProps): React.JSX.Element {
  const { toast } = useToast();
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] =
    useState<CommissionedHoursBudgetItem | null>(null);

  const { data: reconciliation, isLoading } = useGetSlReconciliationQuery({
    branchId,
    from: fromDateKey,
    to: toDateKey,
  });
  const { data: budgets = [] } = useGetCommissionedBudgetsQuery({ branchId });
  const exportMutation = useExportSlReconciliationMutation();
  const deleteBudgetMutation = useDeleteCommissionedBudgetMutation();

  const handleExportCsv = async () => {
    try {
      const res = await exportMutation.mutateAsync({
        branchId,
        from: fromDateKey,
        to: toDateKey,
      });
      toast({
        title: "LA Reconciliation CSV Exported",
        description: `Downloaded ${res.filename}.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Export Failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  const handleDeleteBudget = async (id: string) => {
    try {
      await deleteBudgetMutation.mutateAsync(id);
      toast({ title: "Budget deleted" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Delete failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Header & LA Export */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Text as="h2" size="lg" weight="bold" className="text-slate-900">
            Commissioned vs Rostered vs Delivered Reconciliation
          </Text>
          <Text size="sm" variant="muted">
            Local Authority hours reconciliation across Shared Core, 1:1, 2:1
            (no double-counting), Sleep-Ins, and Waking Nights ({fromDateKey} –{" "}
            {toDateKey}).
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManagePolicy && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingBudget(null);
                setBudgetModalOpen(true);
              }}
              className="rounded-xl gap-1.5"
            >
              <Plus className="size-4" /> Add Budget
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={exportMutation.isPending}
            onClick={handleExportCsv}
            className="rounded-xl gap-1.5"
          >
            <Download className="size-4" />
            {exportMutation.isPending ? "Exporting..." : "Export LA CSV"}
          </Button>
        </div>
      </div>

      {/* Totals KPI Strip */}
      <SlReconciliationKpiStrip reconciliation={reconciliation} />

      {/* Reconciliation Variance Table */}
      <Card variant="white" className="p-4 sm:p-5 rounded-2xl border-slate-200/80 shadow-xs gap-0">
        {isLoading ? (
          <div className="h-44 rounded-xl bg-slate-100 animate-pulse" />
        ) : !reconciliation || reconciliation.rows.length === 0 ? (
          <EmptyState
            title="No commissioned budgets configured"
            description="Add Scheme or Person Supported commissioned budgets to track delivery variance."
          />
        ) : (
          <div className="w-full overflow-x-auto">
            <Table className="min-w-[920px]">
              <TableHeader>
                <TableRow className="border-b border-slate-200 hover:bg-transparent">
                  <TableHead>Scheme / Person</TableHead>
                  <TableHead>LA &amp; PO Ref</TableHead>
                  <TableHead className="text-right">Commissioned</TableHead>
                  <TableHead className="text-right">Rostered</TableHead>
                  <TableHead className="text-right">Delivered</TableHead>
                  <TableHead className="text-right">Variance</TableHead>
                  <TableHead>Risk / Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reconciliation.rows.map((row) => {
                  const scopeLabel =
                    row.scopeType === "Resident"
                      ? row.residentName || "Resident"
                      : row.schemeName || "Scheme";
                  const underDeliveryRisk = row.categories.some(
                    (c) => c.riskFlag === "UnderDelivered",
                  );
                  const overDeliveryRisk = row.categories.some(
                    (c) => c.riskFlag === "OverDelivered",
                  );
                  const variancePercent =
                    row.totalCommissionedWakingHours > 0
                      ? Math.round(
                          (row.wakingVarianceHours /
                            row.totalCommissionedWakingHours) *
                            100,
                        )
                      : null;
                  return (
                    <TableRow key={row.budgetId} className="border-b border-slate-100">
                      <TableCell>
                        <div className="font-semibold text-sm text-slate-900">
                          {scopeLabel}
                        </div>
                        <div className="text-xs text-slate-500">
                          {row.scopeType} ·{" "}
                          {row.categories
                            .filter((c) => c.commissioned > 0 || c.rosteredSupport > 0)
                            .map(
                              (c) =>
                                `${c.category}: ${c.deliveredSupport}/${c.commissioned}${c.unit === "nights" ? "n" : "h"}`,
                            )
                            .join(" · ")}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        <div>{row.commissioningLa || "—"}</div>
                        <div className="text-slate-400">{row.poReference || ""}</div>
                      </TableCell>
                      <TableCell className="text-right text-sm font-medium">
                        {row.totalCommissionedWakingHours}h
                      </TableCell>
                      <TableCell className="text-right text-sm text-sky-700 font-medium">
                        {row.totalRosteredWakingHours}h
                      </TableCell>
                      <TableCell className="text-right text-sm text-emerald-700 font-semibold">
                        {row.totalDeliveredWakingHours}h
                      </TableCell>
                      <TableCell
                        className={`text-right text-sm font-semibold ${
                          row.wakingVarianceHours < 0
                            ? "text-rose-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {row.wakingVarianceHours >= 0 ? "+" : ""}
                        {row.wakingVarianceHours}h
                        {variancePercent !== null ? ` (${variancePercent}%)` : ""}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {underDeliveryRisk && (
                            <Badge variant="outline" className="text-xs bg-rose-50 text-rose-800 border-rose-200 shadow-none">
                              Under-delivery
                            </Badge>
                          )}
                          {overDeliveryRisk && (
                            <Badge variant="outline" className="text-xs bg-amber-50 text-amber-800 border-amber-200 shadow-none">
                              Over-delivery
                            </Badge>
                          )}
                          {!underDeliveryRisk && !overDeliveryRisk && (
                            <Badge variant="outline" className="text-xs bg-emerald-50 text-emerald-800 border-emerald-200 shadow-none">
                              On Track
                            </Badge>
                          )}
                          {row.unverifiedAttendanceCount > 0 && (
                            <Badge variant="outline" className="text-xs bg-slate-100 text-slate-700 shadow-none">
                              {row.unverifiedAttendanceCount} unverified
                            </Badge>
                          )}
                          {row.understaffedTwoToOneCount > 0 && (
                            <Badge variant="outline" className="text-xs bg-rose-50 text-rose-800 border-rose-200 shadow-none">
                              {row.understaffedTwoToOneCount} 2:1 short
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      {canManagePolicy && budgets.length > 0 && (
        <SlBudgetsCard
          budgets={budgets}
          onEdit={(b) => {
            setEditingBudget(b);
            setBudgetModalOpen(true);
          }}
          onDelete={handleDeleteBudget}
        />
      )}

      <CommissionedBudgetModal
        open={budgetModalOpen}
        onOpenChange={setBudgetModalOpen}
        editingBudget={editingBudget}
        schemes={schemes}
        residents={residents}
      />
    </div>
  );
}
