"use client";

import React, { useMemo } from "react";
import type { SlReconciliationResult } from "@repo/rota-engine";
import { Card, Text } from "@repo/ui/components/ui";

interface SlReconciliationKpiStripProps {
  reconciliation?: SlReconciliationResult;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function SlReconciliationKpiStrip({
  reconciliation,
}: SlReconciliationKpiStripProps): React.JSX.Element {
  const totals = useMemo(() => {
    const rows = reconciliation?.rows ?? [];
    let commissionedWakingHours = 0;
    let rosteredWakingHours = 0;
    let deliveredWakingHours = 0;
    let varianceWakingHours = 0;
    let commissionedSleepInNights = 0;
    let deliveredSleepInNights = 0;
    let disturbedSleepHours = 0;

    for (const row of rows) {
      commissionedWakingHours += row.totalCommissionedWakingHours;
      rosteredWakingHours += row.totalRosteredWakingHours;
      deliveredWakingHours += row.totalDeliveredWakingHours;
      varianceWakingHours += row.wakingVarianceHours;
      commissionedSleepInNights += row.totalSleepInNightsCommissioned;
      deliveredSleepInNights += row.totalSleepInNightsDelivered;
      disturbedSleepHours += row.totalDisturbedSleepHours;
    }

    return {
      commissionedWakingHours: round2(commissionedWakingHours),
      rosteredWakingHours: round2(rosteredWakingHours),
      deliveredWakingHours: round2(deliveredWakingHours),
      varianceWakingHours: round2(varianceWakingHours),
      commissionedSleepInNights: round2(commissionedSleepInNights),
      deliveredSleepInNights: round2(deliveredSleepInNights),
      disturbedSleepHours: round2(disturbedSleepHours),
    };
  }, [reconciliation]);

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
        <Text size="xs" variant="muted" weight="semibold">
          Commissioned (Waking)
        </Text>
        <Text size="2xl" weight="bold" className="text-slate-900">
          {totals.commissionedWakingHours}h
        </Text>
      </Card>
      <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
        <Text size="xs" variant="muted" weight="semibold">
          Rostered (Planned)
        </Text>
        <Text size="2xl" weight="bold" className="text-sky-700">
          {totals.rosteredWakingHours}h
        </Text>
      </Card>
      <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
        <Text size="xs" variant="muted" weight="semibold">
          Delivered (Actual)
        </Text>
        <Text size="2xl" weight="bold" className="text-emerald-700">
          {totals.deliveredWakingHours}h
        </Text>
      </Card>
      <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
        <Text size="xs" variant="muted" weight="semibold">
          Variance
        </Text>
        <Text
          size="2xl"
          weight="bold"
          className={
            totals.varianceWakingHours < 0 ? "text-rose-700" : "text-emerald-700"
          }
        >
          {totals.varianceWakingHours >= 0 ? "+" : ""}
          {totals.varianceWakingHours}h
        </Text>
      </Card>
      <Card variant="white" className="p-4 rounded-2xl border-slate-200/80 shadow-xs gap-1">
        <Text size="xs" variant="muted" weight="semibold">
          Sleep-Ins / Disturbed
        </Text>
        <Text size="2xl" weight="bold" className="text-amber-700">
          {totals.deliveredSleepInNights} / {totals.commissionedSleepInNights} (
          {totals.disturbedSleepHours}h)
        </Text>
      </Card>
    </div>
  );
}
