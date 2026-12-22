import type { PrismaClient } from "../../src/generated/client";
import { Prisma } from "../../src/generated/client";
import {
  detectSubDayLeave,
  normalizeFullDayLeaveEndDate,
  normalizeLegacyLeaveStatus,
  parseResidentSupportedLivingHours,
} from "./backfill-rota-helpers";

export interface BackfillStats {
  dryRun: boolean;
  branchesCareSettingUpdated: number;
  branchPoliciesCreated: number;
  nmcPinsBackfilled: number;
  shiftsUpdated: number;
  shiftSlotsCreated: number;
  assignmentsLinked: number;
  leaveRequestsMigrated: number;
  handoversCopied: number;
  handoversSkippedNoAuthor: number;
  schemeBudgetsSeeded: number;
  residentBudgetsSeeded: number;
}

export async function backfillLegacyLeaves(
  db: PrismaClient,
  stats: BackfillStats,
  dryRun: boolean,
): Promise<void> {
  const legacyLeaves = await db.shiftRequest.findMany({
    where: { type: "Leave" },
  });
  for (const req of legacyLeaves) {
    const existing = await db.leaveRequest.findUnique({
      where: { legacyShiftRequestId: req.id },
      select: { id: true },
    });
    if (existing) continue;
    const isPartialDay = detectSubDayLeave(req.startTime, req.endTime);
    const normalizedEndDate = isPartialDay
      ? req.endTime
      : normalizeFullDayLeaveEndDate(req.startTime, req.endTime);
    stats.leaveRequestsMigrated++;
    if (!dryRun) {
      await db.leaveRequest.create({
        data: {
          tenantId: req.tenantId,
          branchId: req.branchId,
          staffId: req.userId,
          type: "Annual Leave",
          startDate: req.startTime,
          endDate: normalizedEndDate,
          isPartialDay,
          startTime: isPartialDay ? req.startTime : null,
          endTime: isPartialDay ? req.endTime : null,
          reason: req.reason,
          adminNotes: req.notes,
          status: normalizeLegacyLeaveStatus(req.status),
          legacyShiftRequestId: req.id,
          createdById: req.userId,
          createdAt: req.createdAt,
        },
      });
    }
  }
}

export async function backfillHandovers(
  db: PrismaClient,
  stats: BackfillStats,
  dryRun: boolean,
): Promise<void> {
  const handovers = await db.handover.findMany({
    where: { deletedAt: null },
    include: {
      shift: {
        select: {
          tenantId: true,
          branchId: true,
          wingId: true,
          assignments: {
            where: { deletedAt: null },
            select: { userId: true },
            take: 1,
          },
        },
      },
    },
  });
  for (const h of handovers) {
    const existing = await db.shiftHandover.findUnique({
      where: { legacyHandoverId: h.id },
      select: { id: true },
    });
    if (existing) continue;

    const resolveValidUserId = async (candidateId: string | null | undefined): Promise<string | null> => {
      if (!candidateId) return null;
      const found = await db.user.findUnique({
        where: { id: candidateId },
        select: { id: true },
      });
      return found?.id ?? null;
    };

    let authorUserId =
      (await resolveValidUserId(h.createdById)) ??
      (await resolveValidUserId(h.shift.assignments[0]?.userId));
    if (!authorUserId) {
      const fallbackUser = await db.user.findFirst({
        where: { tenantId: h.shift.tenantId, deletedAt: null },
        select: { id: true },
      });
      authorUserId = fallbackUser?.id ?? null;
    }
    if (!authorUserId) {
      stats.handoversSkippedNoAuthor++;
      continue;
    }

    stats.handoversCopied++;
    if (!dryRun) {
      await db.shiftHandover.create({
        data: {
          tenantId: h.shift.tenantId,
          branchId: h.shift.branchId,
          shiftId: h.shiftId,
          wingId: h.shift.wingId,
          authorUserId,
          handoverType: "General",
          comment: h.comment,
          missedTasks: h.missedTasks,
          incidentCount: h.incidentCount,
          lockedAt: h.lockedAt,
          legacyHandoverId: h.id,
          createdById: h.createdById ?? authorUserId,
        },
      });
    }
  }
}

export async function backfillCommissionedBudgets(
  db: PrismaClient,
  stats: BackfillStats,
  dryRun: boolean,
): Promise<void> {
  const schemes = await db.scheme.findMany({
    where: { deletedAt: null, commissionedHours: { gt: 0 } },
    select: {
      id: true,
      tenantId: true,
      branchId: true,
      commissioningLa: true,
      commissionedHours: true,
      createdAt: true,
    },
  });
  for (const scheme of schemes) {
    const existing = await db.commissionedHoursBudget.findFirst({
      where: { schemeId: scheme.id, residentId: null, deletedAt: null },
      select: { id: true },
    });
    if (existing) continue;
    stats.schemeBudgetsSeeded++;
    if (!dryRun) {
      await db.commissionedHoursBudget.create({
        data: {
          tenantId: scheme.tenantId,
          branchId: scheme.branchId,
          schemeId: scheme.id,
          commissioningLa: scheme.commissioningLa,
          effectiveFrom: scheme.createdAt,
          sharedCoreHoursPerWeek: scheme.commissionedHours ?? 0,
          notes: "Backfilled from Scheme.commissionedHours",
        },
      });
    }
  }

  const slResidents = await db.resident.findMany({
    where: {
      deletedAt: null,
      NOT: { supportedLivingDetails: { equals: Prisma.AnyNull } },
    },
    select: {
      id: true,
      tenantId: true,
      branchId: true,
      admissionDate: true,
      supportedLivingDetails: true,
    },
  });
  for (const resident of slResidents) {
    const parsed = parseResidentSupportedLivingHours(
      resident.supportedLivingDetails,
    );
    if (!parsed) continue;
    const existing = await db.commissionedHoursBudget.findFirst({
      where: { residentId: resident.id, deletedAt: null },
      select: { id: true },
    });
    if (existing) continue;
    stats.residentBudgetsSeeded++;
    if (!dryRun) {
      await db.commissionedHoursBudget.create({
        data: {
          tenantId: resident.tenantId,
          branchId: resident.branchId,
          residentId: resident.id,
          commissioningLa: parsed.commissioningLa,
          effectiveFrom: resident.admissionDate,
          sharedCoreHoursPerWeek: parsed.sharedCoreHoursPerWeek,
          oneToOneHoursPerWeek: parsed.oneToOneHoursPerWeek,
          twoToOneHoursPerWeek: parsed.twoToOneHoursPerWeek,
          sleepInNightsPerWeek: parsed.sleepInNightsPerWeek,
          wakingNightHoursPerWeek: parsed.wakingNightHoursPerWeek,
          notes: "Backfilled from Resident.supportedLivingDetails",
        },
      });
    }
  }
}
