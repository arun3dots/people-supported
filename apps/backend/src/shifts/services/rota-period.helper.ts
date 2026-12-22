import { prisma } from '@repo/db';
import type { ShiftNotificationService } from './shift-notification.service';

export async function publishPeriodShiftsTx(params: {
  tenantId: string;
  branchId: string;
  weekStartDate: Date;
  weekStart: Date;
  weekEnd: Date;
  actorUserId: string;
  now: Date;
}) {
  const {
    tenantId,
    branchId,
    weekStartDate,
    weekStart,
    weekEnd,
    actorUserId,
    now,
  } = params;
  return prisma.$transaction(async (tx) => {
    const period = await tx.rotaPeriod.upsert({
      where: { branchId_weekStartDate: { branchId, weekStartDate } },
      create: {
        tenantId,
        branchId,
        weekStartDate,
        status: 'Published',
        publishedAt: now,
        publishedById: actorUserId,
        createdById: actorUserId,
        updatedById: actorUserId,
      },
      update: {
        status: 'Published',
        publishedAt: now,
        publishedById: actorUserId,
        updatedById: actorUserId,
      },
    });

    const draftShifts = await tx.shift.findMany({
      where: {
        tenantId,
        branchId,
        deletedAt: null,
        status: 'Draft',
        startTime: { gte: weekStart, lte: weekEnd },
      },
      include: {
        type: { select: { name: true } },
        wing: { select: { name: true } },
        tenant: { select: { name: true } },
        assignments: {
          where: { deletedAt: null },
          include: {
            user: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    });

    if (draftShifts.length > 0) {
      await tx.shift.updateMany({
        where: { id: { in: draftShifts.map((s) => s.id) } },
        data: {
          status: 'Published',
          rotaPeriodId: period.id,
          updatedById: actorUserId,
        },
      });
    }

    return { period, publishedShifts: draftShifts };
  });
}

export function notifyPublishedPeriodShifts(
  notificationService: ShiftNotificationService | undefined,
  publishedShifts: Array<{
    id: string;
    startTime: Date;
    endTime: Date;
    type?: { name: string } | null;
    wing?: { name: string } | null;
    tenant?: { name: string } | null;
    assignments: Array<{
      user?: { id: string; fullName: string; email: string } | null;
    }>;
  }>,
): void {
  if (!notificationService) return;
  for (const shift of publishedShifts) {
    for (const a of shift.assignments) {
      if (!a.user?.email) continue;
      void notificationService.sendAssignmentNotification({
        user: a.user,
        shift,
        tenantName: shift.tenant?.name,
      });
    }
  }
}
