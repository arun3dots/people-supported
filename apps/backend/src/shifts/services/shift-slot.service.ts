import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { prisma, type PrismaTransactionClient } from '@repo/db';
import type {
  AssignShiftSlotDTO,
  CreateShiftAssignmentDTO,
} from '@repo/schema';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { RotaComplianceService } from './rota-compliance.service';
import { RotaPeriodService } from './rota-period.service';
import { ShiftNotificationService } from './shift-notification.service';
import { resolveOrCreateOpenSlotForShift } from './shift-crud.helper';

async function clearSlotAllocationsTx(
  tx: PrismaTransactionClient,
  slotId: string,
  actorUserId: string,
  now: Date,
  cancelAgency: boolean,
): Promise<void> {
  await tx.shiftAssignment.updateMany({
    where: { slotId, deletedAt: null },
    data: { deletedAt: now, deletedById: actorUserId },
  });
  if (cancelAgency) {
    await tx.agencyBooking.updateMany({
      where: { slotId, deletedAt: null, status: { not: 'Cancelled' } },
      data: { status: 'Cancelled', updatedById: actorUserId },
    });
  }
}

@Injectable()
export class ShiftSlotService {
  constructor(
    private readonly complianceService: RotaComplianceService,
    private readonly periodService: RotaPeriodService,
    private readonly auditService: AuditService,
    @Optional() private readonly notificationService?: ShiftNotificationService,
  ) {}

  async assignSlot(
    slotId: string,
    dto: AssignShiftSlotDTO,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const slot = await prisma.shiftRoleSlot.findFirst({
      where: { id: slotId, tenantId, deletedAt: null },
      include: {
        shift: {
          include: {
            type: { select: { name: true } },
            wing: { select: { name: true } },
            tenant: { select: { name: true } },
          },
        },
      },
    });
    if (!slot || slot.shift.deletedAt) {
      throw new NotFoundException('Shift role slot not found');
    }
    if (slot.slotStatus === 'Cancelled' || slot.shift.status === 'Cancelled') {
      throw new BadRequestException('Cannot assign staff to a cancelled slot');
    }

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      slot.branchId,
      slot.shift.startTime,
      slot.shift.endTime,
    );

    const residentIds =
      dto.assignedResidentIds ??
      (slot.assignedResidentIds.length > 0
        ? slot.assignedResidentIds
        : slot.shift.targetResidentIds);
    const roomIds = dto.assignedRoomIds ?? slot.assignedRoomIds;

    const enforced = await this.complianceService.enforceCompliance({
      tenantId,
      branchId: slot.branchId,
      userId: dto.userId,
      actor,
      overrideReason: dto.overrideReason,
      contextLabel: `Slot ${slot.operationalRole}`,
      slot: {
        shiftId: slot.shiftId,
        startTime: slot.shift.startTime,
        endTime: slot.shift.endTime,
        shiftCategory: slot.shift.shiftCategory,
        careType: slot.shift.careType,
        operationalRole: slot.operationalRole,
        requiresNmcPin: slot.requiresNmcPin,
        requiresMedsCompetent: slot.requiresMedsCompetent,
        breakDurationMinutes: slot.shift.breakDurationMinutes,
        isBreakPaid: slot.shift.isBreakPaid,
        isSleepIn: slot.shift.isSleepIn,
        residentIds,
      },
    });

    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      await clearSlotAllocationsTx(
        tx,
        slot.id,
        actor.userId,
        now,
        Boolean(slot.agencyBookingId),
      );
      await tx.openShiftOffer.updateMany({
        where: {
          slotId: slot.id,
          status: { in: ['Open', 'Claimed'] },
          deletedAt: null,
        },
        data: { status: 'Withdrawn', updatedById: actor.userId },
      });

      const updatedSlot = await tx.shiftRoleSlot.update({
        where: { id: slot.id },
        data: {
          slotStatus: 'Assigned',
          assignedUserId: dto.userId,
          agencyBookingId: null,
          assignedResidentIds: residentIds,
          assignedRoomIds: roomIds,
          complianceSnapshot: enforced.complianceSnapshot,
          overrideReason: enforced.overrideReason,
          overrideById: enforced.overrideById,
          flagCompliance: enforced.flagCompliance,
          updatedById: actor.userId,
        },
        include: {
          assignedUser: { select: { id: true, fullName: true, email: true } },
        },
      });

      const assignment = await tx.shiftAssignment.create({
        data: {
          tenantId,
          branchId: slot.branchId,
          shiftId: slot.shiftId,
          userId: dto.userId,
          slotId: slot.id,
          role: slot.operationalRole,
          operationalRole: slot.operationalRole,
          assignedResidentIds: residentIds,
          assignedRoomIds: roomIds,
          complianceSnapshot: enforced.complianceSnapshot,
          overrideReason: enforced.overrideReason,
          overrideById: enforced.overrideById,
          flagCompliance: enforced.flagCompliance,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
          shift: { include: { type: true, wing: true } },
        },
      });

      return { slot: updatedSlot, assignment };
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'SHIFT_SLOT_ASSIGNED',
      entityType: 'ShiftRoleSlot',
      entityId: slot.id,
      entityLabel: `${slot.operationalRole} -> ${result.assignment.user.fullName}`,
      tenantId,
      userId: actor.userId,
      newValue: toJsonValue(result.slot) as Record<string, unknown>,
    });

    if (
      this.notificationService &&
      slot.shift.status === 'Published' &&
      result.assignment.user.email
    ) {
      void this.notificationService.sendAssignmentNotification({
        user: result.assignment.user,
        shift: slot.shift,
        tenantName: slot.shift.tenant?.name,
      });
    }

    return result;
  }

  private async releaseSlot(
    slotId: string,
    tenantId: string,
    actorUserId: string,
    cancelAgency: boolean,
    actionType: 'SHIFT_SLOT_UNASSIGNED' | 'SHIFT_SLOT_REOPENED',
  ) {
    const slot = await prisma.shiftRoleSlot.findFirst({
      where: { id: slotId, tenantId, deletedAt: null },
      include: { shift: true },
    });
    if (!slot) throw new NotFoundException('Shift role slot not found');

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      slot.branchId,
      slot.shift.startTime,
      slot.shift.endTime,
    );

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      await clearSlotAllocationsTx(tx, slot.id, actorUserId, now, cancelAgency);
      return tx.shiftRoleSlot.update({
        where: { id: slot.id },
        data: {
          slotStatus: 'Open',
          assignedUserId: null,
          ...(cancelAgency ? { agencyBookingId: null } : {}),
          overrideReason: null,
          overrideById: null,
          flagCompliance: false,
          updatedById: actorUserId,
        },
      });
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType,
      entityType: 'ShiftRoleSlot',
      entityId: slot.id,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(slot) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  unassignSlot(slotId: string, tenantId: string, actorUserId: string) {
    return this.releaseSlot(
      slotId,
      tenantId,
      actorUserId,
      false,
      'SHIFT_SLOT_UNASSIGNED',
    );
  }

  reopenSlot(slotId: string, tenantId: string, actorUserId: string) {
    return this.releaseSlot(
      slotId,
      tenantId,
      actorUserId,
      true,
      'SHIFT_SLOT_REOPENED',
    );
  }

  async assignStaff(
    dto: CreateShiftAssignmentDTO,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (dto.slotId) {
      const res = await this.assignSlot(
        dto.slotId,
        { userId: dto.userId, overrideReason: dto.overrideReason ?? undefined },
        tenantId,
        actor,
      );
      return res.assignment;
    }

    const targetSlotId = await resolveOrCreateOpenSlotForShift({
      shiftId: dto.shiftId,
      tenantId,
      operationalRole: dto.operationalRole || dto.role,
      actorUserId: actor.userId,
    });
    if (!targetSlotId) throw new NotFoundException('Shift not found');

    const res = await this.assignSlot(
      targetSlotId,
      { userId: dto.userId, overrideReason: dto.overrideReason ?? undefined },
      tenantId,
      actor,
    );
    return res.assignment;
  }

  async unassignStaff(
    assignmentId: string,
    tenantId: string,
    actorUserId: string,
  ): Promise<void> {
    const existing = await prisma.shiftAssignment.findFirst({
      where: { id: assignmentId, deletedAt: null, shift: { tenantId } },
      include: { shift: true },
    });
    if (!existing) throw new NotFoundException('Shift assignment not found');

    if (existing.slotId) {
      await this.unassignSlot(existing.slotId, tenantId, actorUserId);
      return;
    }

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      existing.shift.branchId,
      existing.shift.startTime,
      existing.shift.endTime,
    );

    await prisma.shiftAssignment.update({
      where: { id: assignmentId },
      data: { deletedAt: new Date(), deletedById: actorUserId },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'DELETE',
      entityType: 'ShiftAssignment',
      entityId: assignmentId,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
    });
  }
}
