"use client";

import React from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  Plus,
  Repeat,
  Send,
  Unlock,
} from "lucide-react";
import type { CareSetting, RotaPeriodStatus } from "@repo/rota-engine";
import { Badge, Button, Text } from "@repo/ui/components/ui";
import { cn } from "@repo/ui/lib/utils";
import {
  CARE_SETTING_META,
  formatUkDateRangeLabel,
} from "./rotaWorkspaceUtils";

interface RotaControlBarProps {
  branchName: string;
  careSetting: CareSetting;
  fromDateKey: string;
  toDateKey: string;
  horizonWeeks: 1 | 2 | 4;
  onHorizonChange: (weeks: 1 | 2 | 4) => void;
  onPrevRange: () => void;
  onToday: () => void;
  onNextRange: () => void;
  periodStatus: RotaPeriodStatus;
  draftShiftCount: number;
  canWrite: boolean;
  canPublish: boolean;
  isPublishing: boolean;
  isLocking: boolean;
  onPublishWeek: () => void;
  onLockWeek: () => void;
  onUnlockWeek: () => void;
  onOpenApplyPattern: () => void;
  onAddShift: () => void;
  onExportCsv: () => void;
}

const PERIOD_BADGE_STYLES: Record<RotaPeriodStatus, string> = {
  Draft: "bg-amber-50 text-amber-800 border-amber-200",
  Published: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Locked: "bg-slate-800 text-white border-slate-800",
};

export function RotaControlBar({
  branchName,
  careSetting,
  fromDateKey,
  toDateKey,
  horizonWeeks,
  onHorizonChange,
  onPrevRange,
  onToday,
  onNextRange,
  periodStatus,
  draftShiftCount,
  canWrite,
  canPublish,
  isPublishing,
  isLocking,
  onPublishWeek,
  onLockWeek,
  onUnlockWeek,
  onOpenApplyPattern,
  onAddShift,
  onExportCsv,
}: RotaControlBarProps): React.JSX.Element {
  const settingMeta = CARE_SETTING_META[careSetting];
  const isLocked = periodStatus === "Locked";

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Text as="h1" size="xl" weight="bold" className="text-slate-900">
              Rota &amp; Safe Staffing
            </Text>
            <Badge
              variant="outline"
              className={cn(
                "px-2.5 py-0.5 rounded-full text-xs font-semibold shadow-none",
                settingMeta.badgeClass,
              )}
            >
              {settingMeta.label}
            </Badge>
            <Badge
              variant="outline"
              className={cn(
                "px-2.5 py-0.5 rounded-full text-xs font-semibold shadow-none",
                PERIOD_BADGE_STYLES[periodStatus],
              )}
            >
              {isLocked ? "Locked Period" : `${periodStatus} Period`}
            </Badge>
          </div>
          <Text size="sm" variant="muted" className="truncate">
            {branchName ? `${branchName} · ` : ""}
            {settingMeta.description}
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onExportCsv}
            className="rounded-xl gap-1.5"
          >
            <Download className="size-3.5" />
            Export CSV
          </Button>

          {canWrite && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLocked}
              onClick={onOpenApplyPattern}
              className="rounded-xl gap-1.5"
            >
              <Repeat className="size-3.5" />
              Apply Pattern
            </Button>
          )}

          {canPublish && !isLocked && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLocking}
              onClick={onLockWeek}
              className="rounded-xl gap-1.5 text-slate-700"
            >
              <Lock className="size-3.5" />
              Lock Week
            </Button>
          )}

          {canPublish && isLocked && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLocking}
              onClick={onUnlockWeek}
              className="rounded-xl gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50"
            >
              <Unlock className="size-3.5" />
              Unlock Week
            </Button>
          )}

          {canPublish && !isLocked && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isPublishing}
              onClick={onPublishWeek}
              className="rounded-xl gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              <Send className="size-3.5" />
              {isPublishing
                ? "Publishing..."
                : draftShiftCount > 0
                  ? `Publish Week (${draftShiftCount} draft)`
                  : "Publish Week"}
            </Button>
          )}

          {canWrite && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isLocked}
              onClick={onAddShift}
              className="rounded-xl gap-1.5"
            >
              <Plus className="size-4" />
              Add Shift
            </Button>
          )}
        </div>
      </div>

      {/* Date Range & Horizon Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-slate-50 border border-slate-200 rounded-xl p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onPrevRange}
              aria-label="Previous period"
              className="size-8 rounded-lg"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onToday}
              className="h-8 px-3 text-xs font-semibold text-slate-700"
            >
              Current Week
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onNextRange}
              aria-label="Next period"
              className="size-8 rounded-lg"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
          <Text size="md" weight="semibold" className="text-slate-800">
            {formatUkDateRangeLabel(fromDateKey, toDateKey)}
          </Text>
          <span className="text-xs text-slate-500">UK (Europe/London)</span>
        </div>

        <div className="inline-flex items-center bg-slate-100 rounded-xl p-1 self-start sm:self-auto">
          {([1, 2, 4] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => onHorizonChange(w)}
              className={cn(
                "px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                horizonWeeks === w
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900",
              )}
            >
              {w} {w === 1 ? "Week" : "Weeks"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
