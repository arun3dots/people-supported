import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type { EndShiftDTO, StartShiftDTO } from '@repo/schema';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { isContinuousFollowUpShift } from './shift-continuity.util';
import { RotaPolicyService } from './rota-policy.service';
import {
  CLOCK_SKEW_MS,
  createEndShiftHandoverTx,
  queryShiftActivityLogs,
  resolveClockInPolicy,
  resolveGeofenceStatus,
  verifyUserAssignedToShift,
} from './shift-execution.helper';

@Injectable()
export class ShiftExecutionService {
  constructor(
    private readonly auditService: AuditService,
    @Optional() private readonly policyService?: RotaPolicyService,
  ) {}

  async startShiftLog(
    shiftId: string,
    tenantId: string,
    userId: string,
    input?: string | StartShiftDTO,
  ): Promise<unknown> {
    if (!tenantId || !userId) {
      throw new UnauthorizedException(
        'Authentication context required to start shift',
      );
    }

    const dto: StartShiftDTO =
      typeof input === 'string' ? { notes: input } : (input ?? {});

    const shift = await prisma.shift.findFirst({
      where: { id: shiftId, tenantId, deletedAt: null },
      include: {
        type: true,
        wing: {
          select: {
            latitude: true,
            longitude: true,
            geofenceRadiusMeters: true,
          },
        },
        branch: {
          select: {
            latitude: true,
            longitude: true,
            geofenceRadiusMeters: true,
          },
        },
      },
    });

    if (!shift) {
      throw new NotFoundException(
        'Assigned shift not found for current tenant',
      );
    }
    if (shift.status !== 'Published') {
      throw new BadRequestException(
        'Cannot clock in to a shift that is not Published',
      );
    }

    const { slotId: assignedSlotId } = await verifyUserAssignedToShift(
      shift.id,
      tenantId,
      userId,
    );

    const policy = await resolveClockInPolicy(
      tenantId,
      shift.branchId,
      this.policyService,
    );
    const now = new Date();
    const earliestAllowedMs =
      shift.startTime.getTime() -
      policy.earlyClockInMinutes * 60_000 -
      CLOCK_SKEW_MS;
    if (now.getTime() < earliestAllowedMs) {
      throw new BadRequestException(
        `Cannot clock in more than ${policy.earlyClockInMinutes} minutes before scheduled shift start time`,
      );
    }

    const latestAllowedMs =
      shift.endTime.getTime() +
      policy.lateClockInGraceMinutes * 60_000 +
      CLOCK_SKEW_MS;
    if (now.getTime() > latestAllowedMs) {
      throw new BadRequestException(
        'Shift clock-in window has expired past scheduled shift end.',
      );
    }

    const geofenceStatus = resolveGeofenceStatus({
      requireGeofence: policy.requireGeofence,
      clockInLat: dto.clockInLat,
      clockInLng: dto.clockInLng,
      targetLat: shift.wing?.latitude ?? shift.branch?.latitude ?? null,
      targetLng: shift.wing?.longitude ?? shift.branch?.longitude ?? null,
      radiusMeters:
        shift.wing?.geofenceRadiusMeters ??
        shift.branch?.geofenceRadiusMeters ??
        null,
    });

    const existingLog = await prisma.staffShiftLog.findFirst({
      where: { shiftId: shift.id, tenantId, userId, status: 'Started' },
      include: { shift: { include: { type: true } }, user: true },
    });
    if (existingLog) return existingLog;

    const openPriorLogs = await prisma.staffShiftLog.findMany({
      where: {
        tenantId,
        userId,
        status: 'Started',
        actualEndTime: null,
        shiftId: { not: shift.id },
      },
      include: {
        shift: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            status: true,
            deletedAt: true,
          },
        },
      },
    });
    const continuousPredecessors = openPriorLogs.filter(
      (prior) => prior.shift && isContinuousFollowUpShift(prior.shift, shift),
    );

    const log = await prisma.$transaction(async (tx) => {
      for (const prior of continuousPredecessors) {
        const closedAt =
          prior.shift.endTime.getTime() < now.getTime()
            ? prior.shift.endTime
            : now;
        await tx.staffShiftLog.update({
          where: { id: prior.id },
          data: {
            status: 'Completed',
            actualEndTime: closedAt,
            handoverNotes:
              prior.handoverNotes || 'Auto-transitioned to continuous shift',
          },
        });
      }

      return tx.staffShiftLog.create({
        data: {
          tenantId,
          branchId: shift.branchId,
          shiftId: shift.id,
          userId,
          slotId: dto.slotId ?? assignedSlotId ?? null,
          actualStartTime: now,
          status: 'Started',
          handoverNotes: dto.notes ?? null,
          clockInLat: dto.clockInLat ?? null,
          clockInLng: dto.clockInLng ?? null,
          clockInAccuracyMeters: dto.clockInAccuracyMeters ?? null,
          clockInGeofenceStatus: geofenceStatus,
        },
        include: { shift: { include: { type: true } }, user: true },
      });
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'SHIFT_STARTED',
      entityType: 'StaffShiftLog',
      entityId: log.id,
      entityLabel: `Staff Started Shift (${shift.type?.name || 'Shift'})`,
      tenantId,
      userId,
      newValue: toJsonValue(log) as Record<string, unknown>,
    });

    return log;
  }

  async endShiftLog(
    shiftId: string,
    tenantId: string,
    userId: string,
    input?: EndShiftDTO | string,
    legacyTasksCompleted?: number,
    legacyTasksTotal?: number,
  ): Promise<unknown> {
    if (!tenantId || !userId) {
      throw new UnauthorizedException(
        'Authentication context required to end shift',
      );
    }

    const dto: EndShiftDTO =
      typeof input === 'string'
        ? {
            handoverNotes: input,
            tasksCompleted: legacyTasksCompleted,
            tasksTotal: legacyTasksTotal,
          }
        : (input ?? {
            tasksCompleted: legacyTasksCompleted,
            tasksTotal: legacyTasksTotal,
          });

    const shift = await prisma.shift.findFirst({
      where: { id: shiftId, tenantId, deletedAt: null },
      include: { type: true },
    });
    if (!shift) throw new NotFoundException('Shift not found');

    await verifyUserAssignedToShift(shift.id, tenantId, userId);

    const log = await prisma.staffShiftLog.findFirst({
      where: { shiftId, tenantId, userId, status: 'Started' },
      orderBy: { createdAt: 'desc' },
    });
    if (!log) {
      throw new BadRequestException(
        'Cannot end a shift that has not been started.',
      );
    }

    const now = new Date();
    const updatedLog = await prisma.$transaction(async (tx) => {
      const ended = await tx.staffShiftLog.update({
        where: { id: log.id },
        data: {
          actualEndTime: now,
          status: 'Completed',
          handoverNotes: dto.handoverNotes ?? log.handoverNotes,
          tasksCompleted: dto.tasksCompleted ?? log.tasksCompleted,
          tasksTotal: dto.tasksTotal ?? log.tasksTotal,
          clockOutLat: dto.clockOutLat ?? null,
          clockOutLng: dto.clockOutLng ?? null,
          disturbedSleepMinutes:
            dto.disturbedSleepMinutes ?? log.disturbedSleepMinutes ?? 0,
          disturbedSleepNotes:
            dto.disturbedSleepNotes !== undefined
              ? dto.disturbedSleepNotes
              : log.disturbedSleepNotes,
        },
        include: { shift: { include: { type: true } }, user: true },
      });

      await createEndShiftHandoverTx({
        tx,
        tenantId,
        branchId: shift.branchId,
        shiftId: shift.id,
        staffShiftLogId: ended.id,
        wingId: shift.wingId ?? null,
        userId,
        handoverType: dto.handoverType,
        handoverNotes: dto.handoverNotes,
        tasksTotal: dto.tasksTotal,
        tasksCompleted: dto.tasksCompleted,
        now,
      });

      return ended;
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'SHIFT_ENDED',
      entityType: 'StaffShiftLog',
      entityId: updatedLog.id,
      entityLabel: `Staff Ended Shift (${shift.type?.name || 'Shift'})`,
      tenantId,
      userId,
      newValue: toJsonValue(updatedLog) as Record<string, unknown>,
    });

    return updatedLog;
  }

  async updateHandoverNotes(
    shiftId: string,
    tenantId: string,
    userId: string,
    handoverNotes: string,
  ): Promise<unknown> {
    if (!tenantId || !userId) {
      throw new UnauthorizedException('Authentication context required');
    }

    await verifyUserAssignedToShift(shiftId, tenantId, userId);

    const log = await prisma.staffShiftLog.findFirst({
      where: { shiftId, tenantId, userId, status: 'Started' },
      orderBy: { createdAt: 'desc' },
    });
    if (!log) {
      throw new NotFoundException(
        'Active shift log not found for current staff member',
      );
    }

    const updated = await prisma.staffShiftLog.update({
      where: { id: log.id },
      data: { handoverNotes },
      include: { shift: { include: { type: true } }, user: true },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'HANDOVER_NOTE_ADDED',
      entityType: 'StaffShiftLog',
      entityId: updated.id,
      entityLabel: 'Staff Handover Note Recorded Mid-Shift',
      tenantId,
      userId,
      newValue: { handoverNotes },
    });

    return updated;
  }

  async getShiftLogs(shiftId: string, tenantId: string): Promise<unknown[]> {
    if (!tenantId) return [];
    return queryShiftActivityLogs(shiftId, tenantId);
  }
}
