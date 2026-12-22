import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type { AuthenticatedUser } from '../common/interfaces/request.interface';
import {
  CreateShiftRequestDto,
  UpdateShiftRequestStatusDto,
} from './dto/shift-requests.dto';
import { AuditService } from '../audit/audit.service';
import { toJsonValue } from '../common/utils/json.util';
import { NotificationsService } from '../notifications/notifications.service';
import { ShiftNotificationService } from './services/shift-notification.service';
import { LeaveRequestService } from './services/leave-request.service';
import { ShiftSwapService } from './services/shift-swap.service';
import { getUkDayBounds, toUkDateKey } from '@repo/rota-engine';
import {
  loadUnifiedCompatRequests,
  mapLeaveToLegacyShiftRequest,
  mapSwapToLegacyShiftRequest,
} from './services/shift-requests-compat.helper';

function toActor(userIdOrActor: string | AuthenticatedUser): AuthenticatedUser {
  if (typeof userIdOrActor !== 'string') return userIdOrActor;
  return { userId: userIdOrActor, email: '', roleName: 'Admin' };
}

/**
 * Thin compatibility adapter over unified LeaveRequest and ShiftSwapRequest,
 * keeping existing `/api/shift-requests` mobile & portal clients working cleanly.
 */
@Injectable()
export class ShiftRequestsService {
  constructor(
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    @Optional()
    private readonly shiftNotificationService?: ShiftNotificationService,
    @Optional() private readonly leaveRequestService?: LeaveRequestService,
    @Optional() private readonly shiftSwapService?: ShiftSwapService,
  ) {}

  async create(
    data: CreateShiftRequestDto,
    tenantId: string,
    userIdOrActor: string | AuthenticatedUser,
    branchId: string,
  ) {
    const actor = toActor(userIdOrActor);
    if (!data.startTime) {
      throw new BadRequestException(
        'Start time is required for shift requests.',
      );
    }
    const start = new Date(data.startTime);
    if (Number.isNaN(start.getTime())) {
      throw new BadRequestException(
        'A valid start date and time is required for shift requests.',
      );
    }

    const dayBounds = getUkDayBounds(start);
    let end = data.endTime ? new Date(data.endTime) : dayBounds.end;
    if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
      end =
        dayBounds.end.getTime() > start.getTime()
          ? dayBounds.end
          : new Date(start.getTime() + 8 * 3_600_000);
    }

    // Route Leave requests into unified LeaveRequest when LeaveRequestService is wired
    if (data.type === 'Leave' && this.leaveRequestService) {
      const sameDay = toUkDateKey(start) === toUkDateKey(end);
      const spanHours = (end.getTime() - start.getTime()) / 3_600_000;
      const isPartialDay = sameDay && spanHours < 20;

      const leave = await this.leaveRequestService.create(
        tenantId,
        actor,
        {
          staffId: actor.userId,
          branchId,
          type: 'Annual Leave',
          startDate: start.toISOString(),
          endDate: end.toISOString(),
          isPartialDay,
          startTime: isPartialDay ? start.toISOString() : null,
          endTime: isPartialDay ? end.toISOString() : null,
          reason: data.reason ?? data.notes ?? null,
        },
        branchId,
      );

      return mapLeaveToLegacyShiftRequest(leave, data.shiftId);
    }

    // Route Cover requests linked to a shift into ShiftSwapRequest if an assigned slot exists
    if (data.type === 'Cover' && data.shiftId && this.shiftSwapService) {
      const slot = await prisma.shiftRoleSlot?.findFirst?.({
        where: {
          shiftId: data.shiftId,
          tenantId,
          assignedUserId: actor.userId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (slot) {
        const swap = await this.shiftSwapService.create(tenantId, actor, {
          requesterSlotId: slot.id,
          requestType: 'Cover',
          reason: data.reason ?? data.notes ?? null,
        });
        return mapSwapToLegacyShiftRequest(swap, start, end, data.shiftId);
      }
    }

    // Fallback: legacy ShiftRequest persistence (e.g. Change request or standalone test)
    let resolvedBranchId = branchId;
    if (data.shiftId) {
      const shift = await prisma.shift.findFirst({
        where: { id: data.shiftId, tenantId },
        select: { branchId: true },
      });
      if (!shift) throw new NotFoundException('Shift not found');
      resolvedBranchId = shift.branchId;
    }

    const request = await prisma.shiftRequest.create({
      data: {
        type: data.type,
        startTime: start,
        endTime: end,
        reason: data.reason,
        notes: data.notes,
        shiftId: data.shiftId || null,
        tenantId,
        branchId: resolvedBranchId,
        userId: actor.userId,
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'CREATE',
      entityType: 'ShiftRequest',
      entityId: request.id,
      entityLabel: `${data.type} Request`,
      tenantId,
      userId: actor.userId,
      description: `${data.type} request submitted`,
      newValue: toJsonValue(request) as Record<string, unknown>,
    });

    if (data.type === 'Leave') {
      const admins = await prisma.user.findMany({
        where: {
          tenantId,
          role: { name: { in: ['Admin', 'Manager'] } },
          isActive: true,
        },
        select: { id: true },
      });
      const requester = await prisma.user.findUnique({
        where: { id: actor.userId },
        select: { fullName: true },
      });
      for (const admin of admins) {
        await this.notificationsService.triggerAlert({
          tenantId,
          recipientId: admin.id,
          title: 'New leave request',
          message: `${requester?.fullName || 'A staff member'} submitted a leave request for review.`,
          category: 'SYSTEM',
          priority: 'Medium',
          actionUrl: '/admin/staff/requests',
          metadata: { shiftRequestId: request.id, requesterId: actor.userId },
          preferPushOverEmail: true,
        });
      }
    }

    return request;
  }

  async findAll(tenantId: string, userId?: string, branchId?: string) {
    const legacy = await prisma.shiftRequest.findMany({
      where: {
        tenantId,
        userId: userId || undefined,
        ...(branchId ? { branchId } : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: { select: { id: true, name: true } },
          },
        },
        shift: { include: { type: true, branch: true, wing: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!this.leaveRequestService && !this.shiftSwapService) {
      return legacy;
    }

    return loadUnifiedCompatRequests({
      tenantId,
      userId,
      branchId,
      legacy,
    });
  }

  async updateStatus(
    id: string,
    data: UpdateShiftRequestStatusDto,
    tenantId: string,
    adminIdOrActor: string | AuthenticatedUser,
  ) {
    const actor = toActor(adminIdOrActor);

    if (this.leaveRequestService && prisma.leaveRequest?.findFirst) {
      const leave = await prisma.leaveRequest.findFirst({
        where: { id, tenantId, deletedAt: null },
        select: { id: true },
      });
      if (leave) {
        const mappedStatus =
          data.status === 'Approved' ? 'Approved' : 'Declined';
        return this.leaveRequestService.updateStatus(tenantId, id, actor, {
          status: mappedStatus,
          adminNotes: data.adminNotes,
        });
      }
    }

    if (this.shiftSwapService && prisma.shiftSwapRequest?.findFirst) {
      const swap = await prisma.shiftSwapRequest.findFirst({
        where: { id, tenantId, deletedAt: null },
        select: { id: true },
      });
      if (swap) {
        return this.shiftSwapService.reviewByManager(id, tenantId, actor, {
          decision: data.status === 'Approved' ? 'Approved' : 'Rejected',
          managerNote: data.adminNotes,
        });
      }
    }

    const existing = await prisma.shiftRequest.findFirst({
      where: { id, tenantId },
      include: {
        user: { select: { id: true, email: true, fullName: true } },
        tenant: { select: { name: true } },
      },
    });
    if (!existing) throw new NotFoundException('Shift request not found');

    return prisma.$transaction(async (tx) => {
      const updated = await tx.shiftRequest.update({
        where: { id },
        data: {
          status: data.status,
          notes: data.adminNotes
            ? `${existing.notes || ''}\nAdmin: ${data.adminNotes}`.trim()
            : existing.notes,
        },
      });

      if (data.status === 'Approved' && existing.shiftId) {
        if (existing.type === 'Leave' || existing.type === 'Cover') {
          await tx.shiftAssignment.deleteMany({
            where: { shiftId: existing.shiftId, userId: existing.userId },
          });
        } else if (existing.type === 'Change') {
          await tx.shift.update({
            where: { id: existing.shiftId },
            data: { startTime: existing.startTime, endTime: existing.endTime },
          });
        }
      }

      void this.auditService.emit({
        categoryType: 'STAFF_ACTIVITY',
        actionType: 'UPDATE',
        entityType: 'ShiftRequest',
        entityId: id,
        entityLabel: `${existing.type} Request for ${existing.user?.fullName || 'Staff'}`,
        tenantId,
        userId: actor.userId,
        description: `${existing.type} request ${data.status.toLowerCase()} for ${existing.user?.fullName || 'Staff'}`,
        oldValue: toJsonValue(existing) as Record<string, unknown>,
        newValue: toJsonValue(updated) as Record<string, unknown>,
      });

      if (
        existing.user?.email &&
        (data.status === 'Rejected' || data.status === 'Approved')
      ) {
        void this.shiftNotificationService?.sendShiftRequestDecisionNotification(
          {
            user: existing.user,
            request: {
              id: existing.id,
              type: existing.type,
              status: data.status,
              startTime: existing.startTime,
              endTime: existing.endTime,
              adminNotes: data.adminNotes,
            },
            tenantName: existing.tenant?.name,
          },
        );
      }

      return updated;
    });
  }
}
