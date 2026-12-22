"use client";

import React from "react";
import {
  Building2,
  CalendarDays,
  Clock,
  HeartHandshake,
  Megaphone,
  Scale,
  Settings,
} from "lucide-react";
import type { CareSetting, SettingTerminology } from "@repo/rota-engine";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/ui";
import { cn } from "@repo/ui/lib/utils";
import type { SchemeItem } from "../../../../../../lib/types/facility";
import type { StaffMember } from "../../../../../../lib/types/staff";

export type RotaWorkspaceTab =
  | "staff"
  | "coverage"
  | "residents"
  | "open-agency"
  | "attendance"
  | "reconciliation"
  | "setup";

interface RotaWorkspaceTabsProps {
  activeTab: RotaWorkspaceTab;
  onTabChange: (tab: RotaWorkspaceTab) => void;
  careSetting: CareSetting;
  terminology: SettingTerminology;
  canManagePolicy: boolean;
  openSlotCount: number;
  wings: Array<{ id: string; name: string }>;
  schemes: SchemeItem[];
  staffList: StaffMember[];
  wingFilter: string;
  onWingFilterChange: (v: string) => void;
  schemeFilter: string;
  onSchemeFilterChange: (v: string) => void;
  staffFilter: string;
  onStaffFilterChange: (v: string) => void;
}

export function RotaWorkspaceTabs({
  activeTab,
  onTabChange,
  careSetting,
  terminology,
  canManagePolicy,
  openSlotCount,
  wings,
  schemes,
  staffList,
  wingFilter,
  onWingFilterChange,
  schemeFilter,
  onSchemeFilterChange,
  staffFilter,
  onStaffFilterChange,
}: RotaWorkspaceTabsProps): React.JSX.Element {
  const isSL = careSetting === "SupportedLiving";

  const tabs: Array<{
    id: RotaWorkspaceTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: "staff",
      label: "Staff Grid",
      icon: <CalendarDays className="size-4" />,
    },
    {
      id: "coverage",
      label: terminology.coverageTabLabel,
      icon: <Building2 className="size-4" />,
    },
    {
      id: "residents",
      label: isSL ? "1:1 / 2:1 Support" : `${terminology.residentSingular} 1:1`,
      icon: <HeartHandshake className="size-4" />,
    },
    {
      id: "open-agency",
      label: "Open & Agency",
      icon: <Megaphone className="size-4" />,
      badge: openSlotCount > 0 ? openSlotCount : undefined,
    },
    {
      id: "attendance",
      label: "Attendance & Handovers",
      icon: <Clock className="size-4" />,
    },
    {
      id: "reconciliation",
      label: isSL ? "Commissioned vs Delivered" : "Hours Reconciliation",
      icon: <Scale className="size-4" />,
    },
    ...(canManagePolicy
      ? [
          {
            id: "setup" as const,
            label: "Rota Setup",
            icon: <Settings className="size-4" />,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-3 font-sans">
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-xs">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={cn(
                "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer",
                active
                  ? "bg-emerald-800 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={cn(
                    "ml-0.5 rounded-full px-1.5 py-0.5 text-xs font-bold",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-amber-100 text-amber-900",
                  )}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Compact Scope Filters (shown for schedule views) */}
      {(activeTab === "staff" ||
        activeTab === "coverage" ||
        activeTab === "residents") && (
        <div className="flex flex-wrap items-center gap-2.5">
          {schemes.length > 0 && (
            <Select value={schemeFilter} onValueChange={onSchemeFilterChange}>
              <SelectTrigger className="w-48 h-9 rounded-xl bg-white border-slate-200 text-xs">
                <SelectValue placeholder="All Schemes" />
              </SelectTrigger>
              <SelectContent className="bg-white">
                <SelectItem value="all">All Schemes</SelectItem>
                {schemes.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select value={wingFilter} onValueChange={onWingFilterChange}>
            <SelectTrigger className="w-48 h-9 rounded-xl bg-white border-slate-200 text-xs">
              <SelectValue placeholder={`All ${terminology.locationPlural}`} />
            </SelectTrigger>
            <SelectContent className="bg-white">
              <SelectItem value="all">All {terminology.locationPlural}</SelectItem>
              {wings.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={staffFilter} onValueChange={onStaffFilterChange}>
            <SelectTrigger className="w-48 h-9 rounded-xl bg-white border-slate-200 text-xs">
              <SelectValue placeholder="All Staff" />
            </SelectTrigger>
            <SelectContent className="bg-white">
              <SelectItem value="all">All Staff</SelectItem>
              {staffList.map((st) => (
                <SelectItem key={st.id} value={st.id}>
                  {st.fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
