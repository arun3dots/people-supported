"use client";

import React from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button, Card, Text } from "@repo/ui/components/ui";
import type { CommissionedHoursBudgetItem } from "../../../../../../lib/types/rota";

interface SlBudgetsCardProps {
  budgets: CommissionedHoursBudgetItem[];
  onEdit: (budget: CommissionedHoursBudgetItem) => void;
  onDelete: (id: string) => void;
}

export function SlBudgetsCard({
  budgets,
  onEdit,
  onDelete,
}: SlBudgetsCardProps): React.JSX.Element {
  return (
    <Card
      variant="white"
      className="p-4 sm:p-5 rounded-2xl border-slate-200/80 shadow-xs space-y-3 gap-0"
    >
      <Text size="sm" weight="bold" className="text-slate-900">
        Configured Commissioned Budgets ({budgets.length})
      </Text>
      <div className="space-y-2">
        {budgets.map((b) => (
          <div
            key={b.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs"
          >
            <div>
              <span className="font-semibold text-slate-900">
                {b.resident?.fullName || b.scheme?.name || "Budget"}
              </span>{" "}
              · Core {b.sharedCoreHoursPerWeek}h · 1:1 {b.oneToOneHoursPerWeek}h
              · 2:1 {b.twoToOneHoursPerWeek}h · Sleep-In{" "}
              {b.sleepInNightsPerWeek}n · Night {b.wakingNightHoursPerWeek}h
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onEdit(b)}
                className="h-7 px-2"
              >
                <Pencil className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onDelete(b.id)}
                className="h-7 px-2 text-rose-600"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
