import { prisma, type Prisma } from '@repo/db';
import type { CreateShiftScheduleDTO } from '@repo/schema';
import { formatUkTimeHHmm } from '@repo/rota-engine';
import type { EnforcedComplianceOutcome } from './rota-compliance.service';
import type { ShiftNotificationService } from './shift-notification.service';
import {
  cleanNullableId,
  createShiftSlotsAndAssignmentsTx,
  type ResolvedSlotDraft,
} from './shift-crud.helper';
import { SHIFT_FULL_INCLUDE } from './shift-crud-update.helper';

export async function createShiftsOccurrencesTx(params: {
  tenantId: string;
  branchId: string;
  dto: CreateShiftScheduleDTO;
  typeId: string | null;
  wingId: string | null;
  schemeId: string | null;
  roomId: string | null;
  shiftCategory: string;
  isSleepIn: boolean;
  targetResidentIds: string[];
  occurrences: Array<{ startTime: Date; endTime: Date }>;
  slotDrafts: ResolvedSlotDraft[];
  complianceMap: Map<string, EnforcedComplianceOutcome>;
  actorUserId: string;
}) {
  const {
    tenantId,
    branchId,
    dto,
    typeId,
    wingId,
    schemeId,
    roomId,
    shiftCategory,
    isSleepIn,
    targetResidentIds,
    occurrences,
    slotDrafts,
    complianceMap,
    actorUserId,
  } = params;

  return prisma.$transaction(async (tx) => {
    const createdList = [];
    for (let occIdx = 0; occIdx < occurrences.length; occIdx++) {
      const occ = occurrences[occIdx];
      const durationHours =
        dto.durationHours ??
        Math.round(
          ((occ.endTime.getTime() - occ.startTime.getTime()) / 3_600_000) * 100,
        ) / 100;
      const shiftWindow =
        dto.shiftWindow ??
        `${formatUkTimeHHmm(occ.startTime)} - ${formatUkTimeHHmm(occ.endTime)}`;

      const shift = await tx.shift.create({
        data: {
          tenantId,
          branchId,
          typeId,
          wingId,
          schemeId,
          roomId,
          rotaPeriodId: cleanNullableId(dto.rotaPeriodId),
          patternId: cleanNullableId(dto.patternId),
          startTime: occ.startTime,
          endTime: occ.endTime,
          status: dto.status ?? 'Draft',
          careType: dto.careType ?? null,
          shiftCategory,
          shiftBand: dto.shiftBand ?? null,
          shiftWindow,
          durationHours,
          requiredHeadcount: Math.max(
            dto.requiredHeadcount ?? slotDrafts.length,
            1,
          ),
          breakDurationMinutes: dto.breakDurationMinutes ?? 0,
          isBreakPaid: dto.isBreakPaid ?? false,
          isSleepIn,
          cancellationReason: dto.cancellationReason ?? null,
          targetResidentIds,
          notes: dto.notes ?? null,
          createdById: actorUserId,
          updatedById: actorUserId,
        },
      });

      await createShiftSlotsAndAssignmentsTx({
        tx,
        tenantId,
        branchId,
        shiftId: shift.id,
        occIdx,
        slotDrafts,
        complianceMap,
        actorUserId,
      });

      const hydrated = await tx.shift.findFirst({
        where: { id: shift.id },
        include: SHIFT_FULL_INCLUDE,
      });
      createdList.push(hydrated ?? shift);
    }
    return createdList;
  });
}

export function findShiftsOverlappingRange(params: {
  tenantId: string;
  branchId?: string;
  from?: Date;
  to?: Date;
  wingId?: string;
  schemeId?: string;
}) {
  const where: Prisma.ShiftWhereInput = {
    tenantId: params.tenantId,
    deletedAt: null,
    ...(params.branchId ? { branchId: params.branchId } : {}),
    ...(params.wingId ? { wingId: params.wingId } : {}),
    ...(params.schemeId ? { schemeId: params.schemeId } : {}),
  };

  if (params.from || params.to) {
    where.AND = [
      ...(params.to ? [{ startTime: { lte: params.to } }] : []),
      ...(params.from ? [{ endTime: { gte: params.from } }] : []),
    ];
  }

  return prisma.shift.findMany({
    where,
    include: SHIFT_FULL_INCLUDE,
    orderBy: { startTime: 'asc' },
  });
}

export async function softDeleteShiftCascadeTx(
  id: string,
  actorUserId: string,
): Promise<void> {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.shiftAssignment.updateMany({
      where: { shiftId: id, deletedAt: null },
      data: { deletedAt: now, deletedById: actorUserId },
    });
    await tx.shiftRoleSlot.updateMany({
      where: { shiftId: id, deletedAt: null },
      data: {
        slotStatus: 'Cancelled',
        deletedAt: now,
        deletedById: actorUserId,
      },
    });
    await tx.openShiftOffer.updateMany({
      where: {
        shiftId: id,
        status: { in: ['Open', 'Claimed'] },
        deletedAt: null,
      },
      data: { status: 'Withdrawn', updatedById: actorUserId },
    });
    await tx.shift.update({
      where: { id },
      data: { status: 'Cancelled', deletedAt: now, deletedById: actorUserId },
    });
  });
}

export function notifyShiftTimingUpdated(params: {
  notificationService?: ShiftNotificationService;
  updated: {
    id: string;
    status: string;
    startTime: Date;
    endTime: Date;
    type?: { name: string } | null;
    wing?: { name: string } | null;
    assignments: Array<{
      user?: { id: string; fullName: string; email: string } | null;
    }>;
  };
  previousEndTime: Date;
  nextEnd: Date;
}): void {
  const { notificationService, updated, previousEndTime, nextEnd } = params;
  if (!notificationService || updated.status !== 'Published') return;
  for (const a of updated.assignments) {
    if (!a.user?.email) continue;
    void notificationService.sendShiftUpdatedNotification({
      user: a.user,
      shift: updated,
      previousEndTime,
      isExtended: nextEnd.getTime() > previousEndTime.getTime(),
    });
  }
}
