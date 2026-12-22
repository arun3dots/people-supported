import { prisma, type PrismaTransactionClient } from '@repo/db';
import {
  getUkDayBounds,
  rangesOverlap,
  resolveLeaveWindow,
} from '@repo/rota-engine';
import type { NotificationsService } from '../../notifications/notifications.service';

export interface ReopenedLeaveSlot {
  slotId: string;
  shiftId: string;
  branchId: string;
  operationalRole: string;
  wasPublished: boolean;
}

export async function notifyManagersOfLeaveSubmitted(params: {
  tenantId: string;
  branchId: string | null;
  actorUserId: string;
  staffFullName: string;
  leaveType: string;
  leaveRequestId: string;
  overlappingShiftsCount: number;
  notificationsService?: NotificationsService;
}): Promise<void> {
  if (!params.notificationsService) return;
  const managers = await prisma.user.findMany({
    where: {
      tenantId: params.tenantId,
      isActive: true,
      deletedAt: null,
      role: { name: { in: ['Admin', 'Manager'] } },
      ...(params.branchId
        ? {
            OR: [
              { branches: { some: { branchId: params.branchId } } },
              { branches: { none: {} } },
            ],
          }
        : {}),
    },
    select: { id: true },
  });

  for (const mgr of managers) {
    if (mgr.id === params.actorUserId) continue;
    void params.notificationsService.triggerAlert({
      tenantId: params.tenantId,
      branchId: params.branchId ?? undefined,
      recipientId: mgr.id,
      title: `New ${params.leaveType} Request`,
      message:
        params.overlappingShiftsCount > 0
          ? `${params.staffFullName} requested ${params.leaveType} (${params.overlappingShiftsCount} overlapping rostered shift(s)).`
          : `${params.staffFullName} submitted a ${params.leaveType} request for review.`,
      category: 'ROTA',
      priority: params.overlappingShiftsCount > 0 ? 'High' : 'Medium',
      actionUrl: '/admin/staff/requests',
      metadata: {
        leaveRequestId: params.leaveRequestId,
        overlappingShiftsCount: params.overlappingShiftsCount,
      },
    });
  }
}

export async function reopenConflictingSlotsOnLeaveTx(params: {
  tx: PrismaTransactionClient;
  tenantId: string;
  actorUserId: string;
  leave: {
    id: string;
    staffId: string;
    startDate: Date;
    endDate: Date;
    isPartialDay: boolean;
    startTime: Date | null;
    endTime: Date | null;
  };
  now: Date;
}): Promise<ReopenedLeaveSlot[]> {
  const { tx, tenantId, actorUserId, leave, now } = params;
  const leaveWin = resolveLeaveWindow({
    id: leave.id,
    status: 'Approved',
    startDate: leave.startDate,
    endDate: leave.endDate,
    isPartialDay: leave.isPartialDay,
    startTime: leave.startTime,
    endTime: leave.endTime,
  });

  const padStart = new Date(
    getUkDayBounds(leave.startDate).start.getTime() - 24 * 3_600_000,
  );
  const padEnd = new Date(
    getUkDayBounds(leave.endDate).end.getTime() + 24 * 3_600_000,
  );

  const candidateAssignments = await tx.shiftAssignment.findMany({
    where: {
      userId: leave.staffId,
      deletedAt: null,
      shift: {
        tenantId,
        deletedAt: null,
        status: { not: 'Cancelled' },
        startTime: { lte: padEnd },
        endTime: { gte: padStart },
      },
    },
    include: { shift: true, slot: true },
  });

  const reopened: ReopenedLeaveSlot[] = [];
  for (const a of candidateAssignments) {
    if (
      !rangesOverlap(
        a.shift.startTime,
        a.shift.endTime,
        leaveWin.start,
        leaveWin.end,
      )
    ) {
      continue;
    }
    await tx.shiftAssignment.update({
      where: { id: a.id },
      data: { deletedAt: now, deletedById: actorUserId },
    });
    if (a.slotId && a.slot) {
      await tx.shiftRoleSlot.update({
        where: { id: a.slotId },
        data: {
          slotStatus: 'Open',
          assignedUserId: null,
          updatedById: actorUserId,
        },
      });
      reopened.push({
        slotId: a.slotId,
        shiftId: a.shiftId,
        branchId: a.shift.branchId,
        operationalRole: a.slot.operationalRole,
        wasPublished: a.shift.status === 'Published',
      });
    }
  }
  return reopened;
}
