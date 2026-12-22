import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  CreateUnifiedLeaveRequestDTO,
  UpdateUnifiedLeaveStatusDTO,
} from '@repo/schema';
import { resolveLeaveWindow } from '@repo/rota-engine';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { NotificationsService } from '../../notifications/notifications.service';
import { AccessClient } from '../../auth-access/integration/access-client';
import { ShiftNotificationService } from './shift-notification.service';
import { assertRotaPermission, hasRotaPermission } from './rota-auth.helper';
import {
  notifyManagersOfLeaveSubmitted,
  reopenConflictingSlotsOnLeaveTx,
} from './leave-request.helper';

@Injectable()
export class LeaveRequestService {
  constructor(
    private readonly auditService: AuditService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional()
    private readonly shiftNotificationService?: ShiftNotificationService,
    @Optional() private readonly access?: AccessClient,
  ) {}

  async getAll(
    tenantId: string,
    actor: AuthenticatedUser,
    filters?: { branchId?: string; status?: string; staffId?: string },
  ) {
    const canManage =
      (await hasRotaPermission(actor, 'rota.manageRequests', this.access)) ||
      (await hasRotaPermission(actor, 'rota.read', this.access));

    const effectiveStaffId = canManage ? filters?.staffId : actor.userId;
    const effectiveBranchId = canManage
      ? (actor.activeBranchId ?? filters?.branchId)
      : undefined;

    return prisma.leaveRequest.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(effectiveStaffId ? { staffId: effectiveStaffId } : {}),
        ...(effectiveBranchId
          ? { OR: [{ branchId: effectiveBranchId }, { branchId: null }] }
          : {}),
        ...(filters?.status ? { status: filters.status } : {}),
      },
      include: {
        staff: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: { select: { name: true } },
            profile: { select: { profilePhotoUrl: true, phoneNumber: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(
    tenantId: string,
    actor: AuthenticatedUser,
    dto: CreateUnifiedLeaveRequestDTO,
    resolvedBranchId?: string,
  ) {
    const targetStaffId = dto.staffId || actor.userId;
    if (targetStaffId !== actor.userId) {
      await assertRotaPermission(
        actor,
        'rota.manageRequests',
        this.access,
        'Only rota managers can submit leave requests on behalf of another staff member.',
      );
    }

    const staff = await prisma.user.findFirst({
      where: { id: targetStaffId, tenantId, deletedAt: null },
      select: {
        id: true,
        fullName: true,
        branches: {
          orderBy: { isPrimary: 'desc' },
          take: 1,
          select: { branchId: true },
        },
      },
    });
    if (!staff) {
      throw new NotFoundException('Staff member not found in this tenant');
    }

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      throw new BadRequestException('Valid startDate and endDate are required');
    }
    if (endDate.getTime() < startDate.getTime()) {
      throw new BadRequestException('endDate must be on or after startDate');
    }

    const isPartialDay = Boolean(dto.isPartialDay);
    const startTime = dto.startTime ? new Date(dto.startTime) : null;
    const endTime = dto.endTime ? new Date(dto.endTime) : null;
    if (isPartialDay) {
      if (
        !startTime ||
        !endTime ||
        Number.isNaN(startTime.getTime()) ||
        Number.isNaN(endTime.getTime()) ||
        endTime.getTime() <= startTime.getTime()
      ) {
        throw new BadRequestException(
          'Partial-day leave requires valid startTime and endTime with endTime after startTime.',
        );
      }
    }

    const branchId =
      resolvedBranchId ?? dto.branchId ?? staff.branches[0]?.branchId ?? null;

    const leaveWindow = resolveLeaveWindow({
      id: 'draft',
      status: 'Approved',
      startDate,
      endDate,
      isPartialDay,
      startTime,
      endTime,
    });
    const overlappingShiftsCount = await prisma.shiftAssignment.count({
      where: {
        userId: targetStaffId,
        deletedAt: null,
        shift: {
          tenantId,
          deletedAt: null,
          status: { not: 'Cancelled' },
          startTime: { lte: leaveWindow.end },
          endTime: { gte: leaveWindow.start },
        },
      },
    });

    const created = await prisma.leaveRequest.create({
      data: {
        tenantId,
        branchId,
        staffId: targetStaffId,
        type: dto.type,
        startDate,
        endDate,
        isPartialDay,
        startTime,
        endTime,
        reason: dto.reason ?? null,
        status: 'Pending',
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      include: {
        staff: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: { select: { name: true } },
          },
        },
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'LEAVE_REQUESTED',
      entityType: 'LeaveRequest',
      entityId: created.id,
      entityLabel: `Leave Request (${dto.type})`,
      tenantId,
      userId: actor.userId,
      description: `Leave request submitted for ${staff.fullName}: ${dto.type}`,
      metadata: { overlappingShiftsCount },
      newValue: toJsonValue(created) as Record<string, unknown>,
    });

    await notifyManagersOfLeaveSubmitted({
      tenantId,
      branchId,
      actorUserId: actor.userId,
      staffFullName: staff.fullName,
      leaveType: dto.type,
      leaveRequestId: created.id,
      overlappingShiftsCount,
      notificationsService: this.notificationsService,
    });

    return { ...created, overlappingShiftsCount };
  }

  async updateStatus(
    tenantId: string,
    id: string,
    actor: AuthenticatedUser,
    dto: UpdateUnifiedLeaveStatusDTO,
  ) {
    const existing = await prisma.leaveRequest.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        staff: { select: { id: true, fullName: true, email: true } },
        tenant: { select: { name: true } },
      },
    });
    if (!existing) throw new NotFoundException('Leave request not found');

    const isSelfCancel =
      dto.status === 'Cancelled' &&
      existing.staffId === actor.userId &&
      existing.status === 'Pending';

    if (!isSelfCancel) {
      await assertRotaPermission(
        actor,
        'rota.manageRequests',
        this.access,
        'Permission rota.manageRequests is required to approve or decline leave requests.',
      );
      if (
        actor.activeBranchId &&
        existing.branchId &&
        actor.activeBranchId !== existing.branchId
      ) {
        throw new ForbiddenException(
          'Cannot review a leave request belonging to a different branch.',
        );
      }
    }

    const now = new Date();
    const { updated, reopenedSlots } = await prisma.$transaction(async (tx) => {
      const updatedRow = await tx.leaveRequest.update({
        where: { id: existing.id },
        data: {
          status: dto.status,
          adminNotes:
            dto.adminNotes !== undefined ? dto.adminNotes : existing.adminNotes,
          updatedById: actor.userId,
        },
      });

      const reopened =
        dto.status === 'Approved'
          ? await reopenConflictingSlotsOnLeaveTx({
              tx,
              tenantId,
              actorUserId: actor.userId,
              leave: existing,
              now,
            })
          : [];

      return { updated: updatedRow, reopenedSlots: reopened };
    });

    // Trigger urgent ROT-004 safe-staffing alert if published slots were reopened
    const publishedReopened = reopenedSlots.filter((s) => s.wasPublished);
    if (publishedReopened.length > 0 && this.notificationsService) {
      const first = publishedReopened[0];
      void this.notificationsService.triggerMatrixAlert('ROT-004', {
        tenantId,
        branchId: first.branchId,
        title: `SAFE STAFFING GAP: ${publishedReopened.length} Shift Slot(s) Re-Opened`,
        message: `Approved ${existing.type} for ${existing.staff.fullName} re-opened ${publishedReopened.length} published shift slot(s) requiring cover.`,
        actionUrl: '/admin/staff/rota',
        dedupeKey: `leave-reopen-${existing.id}`,
        dedupeWindowHours: 24,
        metadata: {
          leaveRequestId: existing.id,
          reopenedSlotIds: publishedReopened.map((s) => s.slotId),
        },
      });
    }

    if (
      existing.staff.email &&
      (dto.status === 'Approved' || dto.status === 'Declined')
    ) {
      void this.shiftNotificationService?.sendShiftRequestDecisionNotification({
        user: existing.staff,
        request: {
          id: existing.id,
          type: existing.type,
          status: dto.status === 'Declined' ? 'Rejected' : 'Approved',
          startTime: existing.startTime ?? existing.startDate,
          endTime: existing.endTime ?? existing.endDate,
          adminNotes: dto.adminNotes,
        },
        tenantName: existing.tenant?.name,
      });
    }

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType:
        dto.status === 'Approved'
          ? 'LEAVE_APPROVED'
          : dto.status === 'Declined'
            ? 'LEAVE_REJECTED'
            : 'LEAVE_CANCELLED',
      entityType: 'LeaveRequest',
      entityId: id,
      entityLabel: `Leave Request for ${existing.staff.fullName} (${existing.type})`,
      tenantId,
      userId: actor.userId,
      description: `Leave request ${dto.status.toLowerCase()} for ${existing.staff.fullName} (${reopenedSlots.length} slot(s) re-opened)`,
      oldValue: { status: existing.status },
      newValue: {
        status: dto.status,
        adminNotes: dto.adminNotes,
        reopenedSlotCount: reopenedSlots.length,
      },
    });

    return { ...updated, reopenedSlots };
  }
}
