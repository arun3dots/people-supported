import { toUkDateKey } from "@repo/rota-engine";
import type { PropertyItem, SchemeItem } from "../../../../../../lib/types/facility";
import type { Resident } from "../../../../../../lib/types/resident";
import type { Shift } from "../../../../../../lib/types/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";

export interface ResolvedStaffLocation {
  schemeId: string | null;
  schemeName: string | null;
  propertyId: string | null;
  propertyName: string | null;
}

export interface ResolvedShiftLocation {
  schemeId: string | null;
  schemeName: string | null;
  propertyId: string | null;
  propertyName: string | null;
}

export interface CareTypeBreakdown {
  totalHours: number;
  sharedHours: number;
  oneToOneHours: number;
  twoToOneHours: number;
  sleepInHours: number;
  wakingNightHours: number;
}

export function roundHours(hours: number): number {
  return Math.round(hours * 10) / 10;
}

export function getShiftDateStr(shift: Shift): string {
  try {
    return toUkDateKey(shift.startTime);
  } catch {
    return "";
  }
}

export function getShiftPlannedHours(shift: Shift): number {
  if (shift.careType?.includes("Off") || shift.shiftCategory === "OffRestDay") {
    return 0;
  }
  if (typeof shift.durationHours === "number" && Number.isFinite(shift.durationHours)) {
    return Math.max(0, roundHours(shift.durationHours));
  }
  const startMs = new Date(shift.startTime).getTime();
  const endMs = new Date(shift.endTime).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  return roundHours((endMs - startMs) / (1000 * 60 * 60));
}

export function getShiftDeliveredHours(shift: Shift): number {
  if (shift.careType?.includes("Off")) return 0;
  if (
    typeof shift.actualHoursWorked === "number" &&
    Number.isFinite(shift.actualHoursWorked)
  ) {
    return Math.max(0, roundHours(shift.actualHoursWorked));
  }
  if (shift.staffLogs && shift.staffLogs.length > 0) {
    const loggedHours = shift.staffLogs.reduce((sum, log) => {
      if (!log.actualStartTime || !log.actualEndTime) return sum;
      const startMs = new Date(log.actualStartTime).getTime();
      const endMs = new Date(log.actualEndTime).getTime();
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        return sum;
      }
      return sum + (endMs - startMs) / (1000 * 60 * 60);
    }, 0);
    if (loggedHours > 0) return roundHours(loggedHours);
  }
  if (shift.isCompleted || shift.status === "Completed") {
    return getShiftPlannedHours(shift);
  }
  return 0;
}

export function getShiftAssignedResidentIds(shift: Shift): string[] {
  const ids = new Set<string>();
  shift.targetResidentIds?.forEach((id) => {
    if (id) ids.add(id);
  });
  shift.slots?.forEach((sl) => {
    sl.assignedResidentIds?.forEach((id) => {
      if (id) ids.add(id);
    });
  });
  shift.assignments?.forEach((a) => {
    a.assignedResidentIds?.forEach((id) => {
      if (id) ids.add(id);
    });
  });
  return Array.from(ids);
}

export function getShiftStaffIds(shift: Shift): string[] {
  const ids = new Set<string>();
  shift.userIds?.forEach((id) => {
    if (id) ids.add(id);
  });
  shift.assignments?.forEach((assignment) => {
    if (assignment.userId) ids.add(assignment.userId);
  });
  return Array.from(ids);
}

export function resolveStaffLocation(
  staff: StaffMember,
  schemes: SchemeItem[],
  properties: PropertyItem[],
): ResolvedStaffLocation {
  const rawPropertyId = staff.propertyId ?? staff.assignedWings?.[0]?.id ?? null;
  const matchedProperty = rawPropertyId
    ? properties.find((p) => p.id === rawPropertyId)
    : undefined;

  const propertyId = matchedProperty?.id ?? rawPropertyId;
  const propertyName =
    matchedProperty?.name ??
    staff.property?.name ??
    staff.assignedWings?.[0]?.name ??
    null;

  const rawSchemeId =
    staff.schemeId ??
    staff.scheme?.id ??
    matchedProperty?.schemeId ??
    matchedProperty?.scheme?.id ??
    null;
  const matchedScheme = rawSchemeId
    ? schemes.find((s) => s.id === rawSchemeId)
    : undefined;

  const schemeId = matchedScheme?.id ?? rawSchemeId;
  const schemeName =
    matchedScheme?.name ??
    staff.scheme?.name ??
    matchedProperty?.scheme?.name ??
    null;

  return { schemeId, schemeName, propertyId, propertyName };
}

export function resolveShiftLocation(
  shift: Shift,
  properties: PropertyItem[],
  schemes: SchemeItem[],
  residents: Resident[],
): ResolvedShiftLocation {
  let matchedProperty = shift.wingId
    ? properties.find((p) => p.id === shift.wingId)
    : undefined;

  if (!matchedProperty) {
    const residentIds = getShiftAssignedResidentIds(shift);
    for (const residentId of residentIds) {
      const resident = residents.find((r) => r.id === residentId);
      const wingId = resident?.bed?.room?.wing?.id;
      if (wingId) {
        matchedProperty = properties.find((p) => p.id === wingId);
        if (matchedProperty) break;
      }
    }
  }

  const propertyId = matchedProperty?.id ?? shift.wingId ?? null;
  const propertyName =
    matchedProperty?.name ??
    shift.wing?.name ??
    shift.wardName ??
    shift.location ??
    null;

  const schemeId =
    matchedProperty?.schemeId ?? matchedProperty?.scheme?.id ?? null;
  const matchedScheme = schemeId
    ? schemes.find((s) => s.id === schemeId)
    : undefined;

  return {
    schemeId,
    schemeName: matchedScheme?.name ?? matchedProperty?.scheme?.name ?? null,
    propertyId,
    propertyName,
  };
}

export function getResidentCommissionedHours(residents: Resident[]): number {
  return roundHours(
    residents.reduce(
      (sum, resident) =>
        sum + (resident.supportedLivingDetails?.supportHoursPerWeek ?? 0),
      0,
    ),
  );
}

export function getCommissionedHours(
  schemes: SchemeItem[],
  residents: Resident[],
): number {
  let total = 0;
  const countedResidentIds = new Set<string>();

  for (const scheme of schemes) {
    if (typeof scheme.commissionedHours === "number" && scheme.commissionedHours > 0) {
      total += scheme.commissionedHours;
      residents.forEach((r) => {
        if (r.bed?.room?.wing?.schemeId === scheme.id) {
          countedResidentIds.add(r.id);
        }
      });
    } else {
      residents.forEach((r) => {
        if (r.bed?.room?.wing?.schemeId === scheme.id) {
          countedResidentIds.add(r.id);
          total += r.supportedLivingDetails?.supportHoursPerWeek ?? 0;
        }
      });
    }
  }

  residents.forEach((r) => {
    if (!countedResidentIds.has(r.id)) {
      total += r.supportedLivingDetails?.supportHoursPerWeek ?? 0;
    }
  });

  return roundHours(total);
}

export function computeRotaMetrics(
  schemes: SchemeItem[],
  residents: Resident[],
  weekShifts: Shift[],
) {
  const commissionedHours = getCommissionedHours(schemes, residents);
  let deliveredHours = 0;
  let plannedHours = 0;
  weekShifts.forEach((s) => {
    deliveredHours += getShiftDeliveredHours(s);
    plannedHours += getShiftPlannedHours(s);
  });
  deliveredHours = roundHours(deliveredHours);
  plannedHours = roundHours(plannedHours);
  const targetHours = commissionedHours > 0 ? commissionedHours : plannedHours;
  const completionRate =
    targetHours > 0
      ? Math.min(100, Math.round((deliveredHours / targetHours) * 100))
      : 0;
  return {
    peopleSupportedCount: residents.length,
    commissionedHours,
    deliveredHours,
    plannedHours,
    completionRate,
  };
}

export function getCareTypeBreakdown(shifts: Shift[]): CareTypeBreakdown {
  let shared = 0, oneToOne = 0, twoToOne = 0, sleepIn = 0, wakingNight = 0;

  shifts.forEach((shift) => {
    const hours = getShiftPlannedHours(shift);
    if (hours <= 0) return;
    const careType = shift.careType || shift.shiftCategory || "SharedCore";
    if (careType === "TwoToOne" || careType.includes("2:1")) twoToOne += hours;
    else if (careType === "OneToOne" || careType.includes("1:1")) oneToOne += hours;
    else if (careType === "SleepIn" || careType.includes("Sleep-in")) sleepIn += hours;
    else if (careType === "WakingNight" || careType.includes("Waking Night")) wakingNight += hours;
    else shared += hours;
  });

  const sharedHours = roundHours(shared);
  const oneToOneHours = roundHours(oneToOne);
  const twoToOneHours = roundHours(twoToOne);
  const sleepInHours = roundHours(sleepIn);
  const wakingNightHours = roundHours(wakingNight);

  return {
    totalHours: roundHours(sharedHours + oneToOneHours + twoToOneHours + sleepInHours + wakingNightHours),
    sharedHours,
    oneToOneHours,
    twoToOneHours,
    sleepInHours,
    wakingNightHours,
  };
}

export interface CareBlockAppearance {
  cellClassName: string;
  shortLabel: string;
  subLabel: string;
  isSleepIn: boolean;
  isNight: boolean;
  isOff: boolean;
}

export function getCareBlockAppearance(
  careType?: string | null,
  residentCount = 0,
): CareBlockAppearance {
  const cType = careType || "Shared Care (Core Support)";
  const isSleepIn = cType === "SleepIn" || cType.includes("Sleep-in");
  const isNight = cType === "WakingNight" || cType.includes("Waking Night");
  const isOff = cType === "OffRestDay" || cType.includes("Off");
  const isTwoToOne = cType === "TwoToOne" || cType.includes("2:1");
  const isOneToOne = cType === "OneToOne" || cType.includes("1:1");

  if (isTwoToOne) {
    return { cellClassName: "bg-indigo-50 text-indigo-900 border border-indigo-200/70 hover:bg-indigo-100/70", shortLabel: "2:1", subLabel: "2:1 Support", isSleepIn, isNight, isOff };
  }
  if (isOneToOne) {
    return { cellClassName: "bg-emerald-50 text-emerald-900 border border-emerald-200/70 hover:bg-emerald-100/70", shortLabel: "1:1", subLabel: "1:1 Support", isSleepIn, isNight, isOff };
  }
  if (isSleepIn) {
    return { cellClassName: "bg-amber-50 text-amber-900 border border-amber-200/70 hover:bg-amber-100/70", shortLabel: "Sleep-in", subLabel: "Overnight", isSleepIn, isNight, isOff };
  }
  if (isNight) {
    return { cellClassName: "bg-rose-50 text-rose-900 border border-rose-200/70 hover:bg-rose-100/70", shortLabel: "Night", subLabel: "Waking Night", isSleepIn, isNight, isOff };
  }
  if (isOff) {
    return { cellClassName: "bg-slate-100/80 text-slate-500 border border-slate-200/60 hover:bg-slate-100", shortLabel: "Off", subLabel: "Rest Day", isSleepIn, isNight, isOff };
  }
  if (cType === "NursingFloor") {
    return { cellClassName: "bg-indigo-50 text-indigo-900 border border-indigo-200/70 hover:bg-indigo-100/70", shortLabel: "Nursing", subLabel: "Nursing Floor", isSleepIn, isNight, isOff };
  }
  if (cType === "ResidentialFloor") {
    return { cellClassName: "bg-sky-50 text-sky-900 border border-sky-200/70 hover:bg-sky-100/70", shortLabel: "Floor", subLabel: "Residential Floor", isSleepIn, isNight, isOff };
  }

  return {
    cellClassName: "bg-sky-50 text-sky-900 border border-sky-200/70 hover:bg-sky-100/70",
    shortLabel: "Shared",
    subLabel: residentCount > 0 ? `${residentCount} ${residentCount === 1 ? "person" : "people"}` : "Shared Care",
    isSleepIn,
    isNight,
    isOff,
  };
}
