import type { ShiftCategory } from "./types";
import { isRnOperationalRole } from "./setting-defaults";
import {
  addUkCalendarDaysToKey,
  diffUkDateKeysDays,
  getUkDayOfWeek,
  getUkWeekStartDateKey,
  overlapDurationMinutes,
  resolveShiftWindowUtc,
} from "./uk-time";

export interface RotaPatternSlotTemplate {
  id: string;
  weekIndex: number; // 0-based: 0 .. cycleWeeks - 1
  dayOfWeek: number; // 0=Sunday .. 6=Saturday
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  shiftTypeId?: string | null;
  shiftCategory: ShiftCategory | string;
  wingId?: string | null;
  schemeId?: string | null;
  residentIds?: readonly string[];
  operationalRole: string;
  requiredCount: number;
  defaultUserId?: string | null;
  isNurseInCharge?: boolean;
  isShiftLeader?: boolean;
  requiresNmcPin?: boolean;
  requiresMedsCompetent?: boolean;
  breakMinutes?: number;
  isBreakPaid?: boolean;
}

export interface RotaPatternInput {
  id: string;
  name: string;
  cycleWeeks: number; // 1..4
  wingId?: string | null;
  schemeId?: string | null;
  slots: readonly RotaPatternSlotTemplate[];
}

export interface ExistingPatternShiftRef {
  id: string;
  wingId?: string | null;
  schemeId?: string | null;
  startTime: Date;
  endTime: Date;
  shiftCategory?: string | null;
  targetResidentIds?: readonly string[];
}

export interface ExpandedSlotSkeleton {
  slotIndex: number;
  operationalRole: string;
  slotStatus: "Open" | "Assigned";
  assignedUserId: string | null;
  isNurseInCharge: boolean;
  isShiftLeader: boolean;
  requiresNmcPin: boolean;
  requiresMedsCompetent: boolean;
  assignedResidentIds: string[];
}

export interface ExpandedShiftSkeleton {
  templateSlotId: string;
  ukDateKey: string;
  weekIndex: number;
  dayOfWeek: number;
  startTime: Date;
  endTime: Date;
  shiftWindow: string;
  shiftTypeId: string | null;
  shiftCategory: string;
  isSleepIn: boolean;
  wingId: string | null;
  schemeId: string | null;
  targetResidentIds: string[];
  requiredHeadcount: number;
  breakDurationMinutes: number;
  isBreakPaid: boolean;
  slots: ExpandedSlotSkeleton[];
  duplicateConflictShiftIds: string[];
}

export interface ExpandRotaPatternInput {
  pattern: RotaPatternInput;
  fromDateKey: string;
  toDateKey: string;
  anchorWeekStartKey?: string;
  existingShifts?: readonly ExistingPatternShiftRef[];
}

export interface ExpandRotaPatternResult {
  patternId: string;
  patternName: string;
  cycleWeeks: number;
  anchorWeekStartKey: string;
  fromDateKey: string;
  toDateKey: string;
  shifts: ExpandedShiftSkeleton[];
  totalShifts: number;
  totalSlots: number;
  duplicateConflictsCount: number;
}

export function expandRotaPattern(
  input: ExpandRotaPatternInput,
): ExpandRotaPatternResult {
  const { pattern, fromDateKey, toDateKey, existingShifts = [] } = input;
  const cycleWeeks = Math.max(1, Math.min(4, Math.floor(pattern.cycleWeeks)));
  const anchorWeekStartKey = getUkWeekStartDateKey(
    input.anchorWeekStartKey ?? fromDateKey,
  );
  const totalDays = diffUkDateKeysDays(fromDateKey, toDateKey);
  if (totalDays < 0) {
    throw new Error("toDateKey must be on or after fromDateKey.");
  }

  const shifts: ExpandedShiftSkeleton[] = [];
  let totalSlots = 0;
  let duplicateConflictsCount = 0;

  for (let offset = 0; offset <= totalDays; offset++) {
    const ukDateKey = addUkCalendarDaysToKey(fromDateKey, offset);
    const dayOfWeek = getUkDayOfWeek(ukDateKey);
    const currentWeekStartKey = getUkWeekStartDateKey(ukDateKey);
    const diffWeeks = Math.floor(
      diffUkDateKeysDays(anchorWeekStartKey, currentWeekStartKey) / 7,
    );
    const weekIndex = ((diffWeeks % cycleWeeks) + cycleWeeks) % cycleWeeks;

    const matchingTemplates = pattern.slots.filter(
      (s) => s.weekIndex === weekIndex && s.dayOfWeek === dayOfWeek,
    );

    for (const tpl of matchingTemplates) {
      const { startTime, endTime } = resolveShiftWindowUtc(
        ukDateKey,
        tpl.startTime,
        tpl.endTime,
      );
      const wingId = tpl.wingId ?? pattern.wingId ?? null;
      const schemeId = tpl.schemeId ?? pattern.schemeId ?? null;
      const residentIds = [...(tpl.residentIds ?? [])];
      const requiredCount = Math.max(1, tpl.requiredCount);
      const requiresNmcPin =
        tpl.requiresNmcPin ?? isRnOperationalRole(tpl.operationalRole);

      const slots: ExpandedSlotSkeleton[] = [];
      for (let i = 1; i <= requiredCount; i++) {
        const assignedUserId = i === 1 && tpl.defaultUserId ? tpl.defaultUserId : null;
        slots.push({
          slotIndex: i,
          operationalRole: tpl.operationalRole,
          slotStatus: assignedUserId ? "Assigned" : "Open",
          assignedUserId,
          isNurseInCharge: i === 1 && Boolean(tpl.isNurseInCharge),
          isShiftLeader: i === 1 && Boolean(tpl.isShiftLeader),
          requiresNmcPin,
          requiresMedsCompetent: Boolean(tpl.requiresMedsCompetent),
          assignedResidentIds: residentIds,
        });
      }

      const candidateMin = Math.max(
        1,
        (endTime.getTime() - startTime.getTime()) / 60_000,
      );
      const duplicateConflictShiftIds = existingShifts
        .filter((existing) => {
          if (wingId && existing.wingId !== wingId) return false;
          if (!wingId && schemeId && existing.schemeId !== schemeId) return false;
          if (
            existing.shiftCategory &&
            existing.shiftCategory !== tpl.shiftCategory
          ) {
            return false;
          }
          if (
            residentIds.length > 0 &&
            existing.targetResidentIds &&
            existing.targetResidentIds.length > 0 &&
            !residentIds.some((id) => existing.targetResidentIds!.includes(id))
          ) {
            return false;
          }
          const overlapMin = overlapDurationMinutes(
            startTime,
            endTime,
            existing.startTime,
            existing.endTime,
          );
          if (overlapMin <= 0) return false;
          const existingMin = Math.max(
            1,
            (existing.endTime.getTime() - existing.startTime.getTime()) / 60_000,
          );
          // Ignore short handover overlaps (e.g. Early 07:00-15:00 vs Late 14:00-22:00)
          return overlapMin >= 0.5 * Math.min(candidateMin, existingMin);
        })
        .map((existing) => existing.id);

      if (duplicateConflictShiftIds.length > 0) {
        duplicateConflictsCount++;
      }

      totalSlots += slots.length;
      shifts.push({
        templateSlotId: tpl.id,
        ukDateKey,
        weekIndex,
        dayOfWeek,
        startTime,
        endTime,
        shiftWindow: `${tpl.startTime} - ${tpl.endTime}`,
        shiftTypeId: tpl.shiftTypeId ?? null,
        shiftCategory: tpl.shiftCategory,
        isSleepIn: tpl.shiftCategory === "SleepIn",
        wingId,
        schemeId,
        targetResidentIds: residentIds,
        requiredHeadcount: requiredCount,
        breakDurationMinutes: tpl.breakMinutes ?? 0,
        isBreakPaid: Boolean(tpl.isBreakPaid),
        slots,
        duplicateConflictShiftIds,
      });
    }
  }

  return {
    patternId: pattern.id,
    patternName: pattern.name,
    cycleWeeks,
    anchorWeekStartKey,
    fromDateKey,
    toDateKey,
    shifts,
    totalShifts: shifts.length,
    totalSlots,
    duplicateConflictsCount,
  };
}
