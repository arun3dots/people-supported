"use client";

import React from "react";
import { Card, Text } from "@repo/ui/components/ui";
import { cn } from "@repo/ui/lib/utils";

interface HandoverKpiGridProps {
  totalTasks: number;
  completedTasks: number;
  carriedOverTasks: number;
  openIncidents: number;
}

export function HandoverKpiGrid({
  totalTasks,
  completedTasks,
  carriedOverTasks,
  openIncidents,
}: HandoverKpiGridProps): React.JSX.Element {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <Card
        variant="white"
        className="p-4 rounded-2xl border-slate-200/90 shadow-xs flex flex-col justify-between gap-0 min-h-22"
      >
        <Text size="md" weight="semibold" className="text-slate-700 leading-tight">
          Total shift tasks
        </Text>
        <Text size="2xl" weight="bold" className="text-slate-900 mt-2">
          {totalTasks}
        </Text>
      </Card>
      <Card
        variant="white"
        className="p-4 rounded-2xl border-slate-200/90 shadow-xs flex flex-col justify-between gap-0 min-h-22"
      >
        <Text size="md" weight="semibold" className="text-slate-700 leading-tight">
          Completed on shift
        </Text>
        <Text size="2xl" weight="bold" className="text-emerald-700 mt-2">
          {completedTasks}
        </Text>
      </Card>
      <Card
        variant="white"
        className="p-4 rounded-2xl border-slate-200/90 shadow-xs flex flex-col justify-between gap-0 min-h-22"
      >
        <Text size="md" weight="semibold" className="text-slate-700 leading-tight">
          Tasks to hand over
        </Text>
        <Text
          size="2xl"
          weight="bold"
          className={cn(
            "mt-2",
            carriedOverTasks > 0 ? "text-amber-700" : "text-slate-900",
          )}
        >
          {carriedOverTasks}
        </Text>
      </Card>
      <Card
        variant="white"
        className="p-4 rounded-2xl border-slate-200/90 shadow-xs flex flex-col justify-between gap-0 min-h-22"
      >
        <Text size="md" weight="semibold" className="text-slate-700 leading-tight">
          Active safety incidents
        </Text>
        <Text
          size="2xl"
          weight="bold"
          className={cn(
            "mt-2",
            openIncidents > 0 ? "text-rose-600" : "text-slate-900",
          )}
        >
          {openIncidents}
        </Text>
      </Card>
    </div>
  );
}
