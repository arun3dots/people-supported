"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  addUkCalendarDaysToKey,
  getUkDayBounds,
  getUkRangeExclusiveEnd,
  type RotaPeriodStatus,
} from "@repo/rota-engine";
import { useToast } from "@repo/ui/hooks";
import { useAuth } from "../../../../../../lib/context/AuthContext";
import {
  useGetRotaPeriodsQuery,
  useGetRotaPolicyQuery,
  useGetSafeStaffingGapsQuery,
  useGetShiftsQuery,
  useGetStaffAvailabilityQuery,
  useLockRotaPeriodMutation,
  usePublishRotaPeriodMutation,
  useUnlockRotaPeriodMutation,
} from "../../../../../../lib/queries/shifts";
import { useGetStaffQuery } from "../../../../../../lib/queries/staff";
import {
  useGetPropertiesQuery,
  useGetSchemesQuery,
  useGetWingsQuery,
} from "../../../../../../lib/queries/facility";
import { useGetResidentsQuery } from "../../../../../../lib/queries/residents";
import { useExportShiftsReportMutation } from "../../../../../../lib/queries/reports";
import type { RotaWorkspaceTab } from "./RotaWorkspaceTabs";
import { resolveStaffLocation } from "./rotaDataUtils";
import {
  buildUkHorizonDays,
  extractRotaApiError,
  getFallbackTerminology,
  getTodayUkWeekStartKey,
} from "./rotaWorkspaceUtils";

const VALID_TABS: readonly RotaWorkspaceTab[] = [
  "staff",
  "coverage",
  "residents",
  "open-agency",
  "attendance",
  "reconciliation",
  "setup",
];

export function useRotaWorkspaceState() {
  const { toast } = useToast();
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tabParam = searchParams?.get("tab");

  const [weekStartKey, setWeekStartKey] = useState<string>(getTodayUkWeekStartKey);
  const [horizonWeeks, setHorizonWeeks] = useState<1 | 2 | 4>(1);
  const [activeTab, setActiveTab] = useState<RotaWorkspaceTab>("staff");
  const [schemeFilter, setSchemeFilter] = useState("all");
  const [wingFilter, setWingFilter] = useState("all");
  const [staffFilter, setStaffFilter] = useState("all");
  const [gapOverrideModal, setGapOverrideModal] = useState<string[] | null>(null);
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);

  useEffect(() => {
    if (tabParam && VALID_TABS.includes(tabParam as RotaWorkspaceTab)) {
      setActiveTab(tabParam as RotaWorkspaceTab);
    } else if (tabParam === "hours") {
      setActiveTab("reconciliation");
    } else if (tabParam === "allocation") {
      setActiveTab("coverage");
    }
  }, [tabParam]);

  const handleTabChange = (nextTab: RotaWorkspaceTab) => {
    setActiveTab(nextTab);
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (nextTab === "staff") params.delete("tab");
    else params.set("tab", nextTab);
    const q = params.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  const days = useMemo(
    () => buildUkHorizonDays(weekStartKey, horizonWeeks),
    [weekStartKey, horizonWeeks],
  );
  const fromDateKey = days[0]?.dateStr ?? weekStartKey;
  const toDateKey = days[days.length - 1]?.dateStr ?? weekStartKey;
  const fromIso = useMemo(
    () => getUkDayBounds(fromDateKey).start.toISOString(),
    [fromDateKey],
  );
  const toIso = useMemo(
    () => getUkRangeExclusiveEnd(toDateKey).toISOString(),
    [toDateKey],
  );

  const branchId = user?.activeBranchId ?? undefined;
  const { data: policyData } = useGetRotaPolicyQuery({ branchId });
  const { data: shifts = [], isLoading: shiftsLoading } = useGetShiftsQuery({
    branchId,
    from: fromIso,
    to: toIso,
    wingId: wingFilter !== "all" ? wingFilter : undefined,
    schemeId: schemeFilter !== "all" ? schemeFilter : undefined,
  });
  const { data: periods = [] } = useGetRotaPeriodsQuery({
    branchId,
    from: fromDateKey,
    to: toDateKey,
  });
  const { data: gapEval, isLoading: gapsLoading } = useGetSafeStaffingGapsQuery({
    branchId,
    from: fromDateKey,
    to: toDateKey,
    includeDrafts: true,
  });
  const { data: staffData = [], isLoading: staffLoading } = useGetStaffQuery();
  const { data: schemes = [] } = useGetSchemesQuery();
  const { data: properties = [] } = useGetPropertiesQuery();
  const { data: wingsData = [] } = useGetWingsQuery();
  const { data: residentsData = [] } = useGetResidentsQuery();
  const { data: availabilities = [] } = useGetStaffAvailabilityQuery({
    branchId,
  });

  const publishPeriodMutation = usePublishRotaPeriodMutation();
  const lockPeriodMutation = useLockRotaPeriodMutation();
  const unlockPeriodMutation = useUnlockRotaPeriodMutation();
  const exportShiftsMutation = useExportShiftsReportMutation();

  const staffList = useMemo(
    () => (Array.isArray(staffData) ? staffData : []),
    [staffData],
  );
  const residents = useMemo(
    () =>
      Array.isArray(residentsData)
        ? residentsData.filter((r) => r.status === "Active")
        : [],
    [residentsData],
  );
  const wings = useMemo(() => {
    if (policyData?.wings && policyData.wings.length > 0) return policyData.wings;
    return (Array.isArray(wingsData) ? wingsData : []).map((w) => ({
      id: w.id,
      name: w.name,
      careSettingOverride: w.careSettingOverride ?? null,
      effectiveCareSetting: w.careSettingOverride ?? ("SupportedLiving" as const),
      latitude: w.latitude ?? null,
      longitude: w.longitude ?? null,
      geofenceRadiusMeters: w.geofenceRadiusMeters ?? null,
    }));
  }, [policyData?.wings, wingsData]);

  const careSetting = policyData?.careSetting ?? "SupportedLiving";
  const terminology =
    policyData?.terminology ?? getFallbackTerminology(careSetting);
  const currentPeriod = periods.find(
    (p) => String(p.weekStartDate).slice(0, 10) === weekStartKey,
  );
  const periodStatus: RotaPeriodStatus = currentPeriod?.status ?? "Draft";
  const isLocked = periodStatus === "Locked";

  const roleUpper = (user?.roleName ?? "").toUpperCase();
  const isAdmin = roleUpper === "ADMIN" || roleUpper === "SUPERADMIN";
  const rotaPerms = user?.permissions?.rota;
  const legacyMgr = roleUpper === "MANAGER" && !rotaPerms;
  const permissions = {
    canWrite: Boolean(isAdmin || legacyMgr || rotaPerms?.write),
    canPublish: Boolean(isAdmin || legacyMgr || rotaPerms?.publish),
    canDelete: Boolean(isAdmin || legacyMgr || rotaPerms?.delete),
    canManageAgency: Boolean(isAdmin || legacyMgr || rotaPerms?.manageAgency),
    canManageRequests: Boolean(isAdmin || legacyMgr || rotaPerms?.manageRequests),
    canManagePolicy: Boolean(isAdmin || rotaPerms?.managePolicy),
  };

  const filteredStaff = useMemo(
    () =>
      staffList.filter((m) => {
        if (staffFilter !== "all" && m.id !== staffFilter) return false;
        const loc = resolveStaffLocation(m, schemes, properties);
        if (schemeFilter !== "all" && loc.schemeId !== schemeFilter) return false;
        if (wingFilter !== "all" && loc.propertyId !== wingFilter) return false;
        return true;
      }),
    [staffList, schemes, properties, schemeFilter, wingFilter, staffFilter],
  );

  const draftShiftCount = useMemo(
    () => shifts.filter((s) => s.status === "Draft" || !s.status).length,
    [shifts],
  );
  const openSlotCount = useMemo(
    () =>
      shifts.reduce(
        (sum, s) =>
          sum +
          (s.slots ?? []).filter(
            (sl) => sl.slotStatus === "Open" || sl.slotStatus === "Offered",
          ).length,
        0,
      ),
    [shifts],
  );

  const handlePublishWeek = async (overrideReason?: string) => {
    try {
      const res = await publishPeriodMutation.mutateAsync({
        branchId,
        weekStartDate: weekStartKey,
        overrideSafeStaffingReason: overrideReason,
      });
      setGapOverrideModal(null);
      toast({
        title: "Rota Week Published",
        description: `Published ${res.publishedShiftCount} draft shift(s) for week ${weekStartKey}.`,
      });
    } catch (err) {
      const parsed = extractRotaApiError(err);
      if (parsed.code === "SAFE_STAFFING_GAP_OVERRIDE_REQUIRED") {
        const msgs = Array.isArray(parsed.gaps)
          ? parsed.gaps.map((g) =>
              typeof g === "object" && g && "message" in g
                ? String((g as { message: unknown }).message)
                : String(g),
            )
          : [parsed.message];
        setGapOverrideModal(msgs);
        return;
      }
      toast({
        variant: "destructive",
        title: "Publish Blocked",
        description: parsed.message,
      });
    }
  };

  const handleLockWeek = async () => {
    try {
      await lockPeriodMutation.mutateAsync({
        branchId,
        weekStartDate: weekStartKey,
      });
      toast({
        title: "Rota Week Locked",
        description: `Week ${weekStartKey} is locked against edits.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Lock Failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  const handleUnlockWeek = async (unlockReason: string) => {
    try {
      await unlockPeriodMutation.mutateAsync({
        branchId,
        weekStartDate: weekStartKey,
        unlockReason,
      });
      setUnlockModalOpen(false);
      toast({ title: "Rota Week Unlocked" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Unlock Failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await exportShiftsMutation.mutateAsync();
      toast({
        title: "Rota Exported",
        description: `${res?.rowCount ?? 0} shifts exported to CSV.`,
      });
    } catch {
      toast({ variant: "destructive", title: "Export Failed" });
    }
  };

  return {
    branchId,
    weekStartKey,
    horizonWeeks,
    setHorizonWeeks,
    goPrevRange: () =>
      setWeekStartKey((k) => addUkCalendarDaysToKey(k, -7 * horizonWeeks)),
    goToday: () => setWeekStartKey(getTodayUkWeekStartKey()),
    goNextRange: () =>
      setWeekStartKey((k) => addUkCalendarDaysToKey(k, 7 * horizonWeeks)),
    activeTab,
    handleTabChange,
    schemeFilter,
    setSchemeFilter,
    wingFilter,
    setWingFilter,
    staffFilter,
    setStaffFilter,
    days,
    fromDateKey,
    toDateKey,
    fromIso,
    toIso,
    policyData,
    shifts,
    gapEval,
    gapsLoading,
    isLoading: shiftsLoading || staffLoading,
    staffList,
    filteredStaff,
    residents,
    schemes,
    properties,
    wings,
    availabilities,
    careSetting,
    terminology,
    periodStatus,
    isLocked,
    permissions,
    draftShiftCount,
    openSlotCount,
    gapOverrideModal,
    setGapOverrideModal,
    unlockModalOpen,
    setUnlockModalOpen,
    isPublishing: publishPeriodMutation.isPending,
    isLocking: lockPeriodMutation.isPending || unlockPeriodMutation.isPending,
    handlePublishWeek,
    handleLockWeek,
    handleUnlockWeek,
    handleExportCsv,
  };
}
