import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  AttendanceAdjustmentDTO,
  ShiftHandoverCreateDTO,
} from '@repo/schema';
import { calculateShiftDurationBreakdown } from '@repo/rota-engine';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { AccessClient } from '../../auth-access/integration/access-client';
import { hasRotaPermission } from './rota-auth.helper';

@Injectable()
export class ShiftAttendanceService {
  constructor(
    private readonly auditService: AuditService,
    @Optional() private readonly access?: AccessClient,
  ) {}

  async listAttendanceLogs(params: {
    tenantId: string;
    branchId: string;
    from?: Date;
    to?: Date;
    userId?: string;
    attendanceStatus?: string;
  }) {
    const logs = await prisma.staffShiftLog.findMany({
      where: {
        tenantId: params.tenantId,
        branchId: params.branchId,
        ...(params.userId ? { userId: params.userId } : {}),
        ...(params.attendanceStatus
          ? { attendanceStatus: params.attendanceStatus }
          : {}),
        ...(params.from || params.to
          ? {
              shift: {
                deletedAt: null,
                ...(params.to ? { startTime: { lte: params.to } } : {}),
                ...(params.from ? { endTime: { gte: params.from } } : {}),
              },
            }
          : { shift: { deletedAt: null } }),
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: { select: { name: true } },
          },
        },
        shift: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            shiftCategory: true,
            careType: true,
            breakDurationMinutes: true,
            isBreakPaid: true,
            isSleepIn: true,
            wing: { select: { id: true, name: true } },
            type: { select: { id: true, name: true } },
          },
        },
        slot: {
          select: {
            id: true,
            operationalRole: true,
            isNurseInCharge: true,
            isShiftLeader: true,
          },
        },
        shiftHandovers: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          include: { authorUser: { select: { id: true, fullName: true } } },
        },
      },
      orderBy: { actualStartTime: 'desc' },
      take: 500,
    });

    return logs.map((log) => {
      const effStart = log.adjustedStartTime ?? log.actualStartTime;
      const effEnd = log.adjustedEndTime ?? log.actualEndTime;
      const breakdown = effEnd
        ? calculateShiftDurationBreakdown({
            startTime: effStart,
            endTime: effEnd,
            breakDurationMinutes:
              log.adjustedBreakMinutes ?? log.shift.breakDurationMinutes,
            isBreakPaid: log.shift.isBreakPaid,
            isSleepIn:
              log.shift.isSleepIn || log.shift.shiftCategory === 'SleepIn',
            disturbedSleepMinutes: log.disturbedSleepMinutes,
          })
        : null;

      return {
        ...log,
        effectiveStartTime: effStart,
        effectiveEndTime: effEnd,
        durationBreakdown: breakdown,
      };
    });
  }

  async adjustAttendanceLog(
    logId: string,
    dto: AttendanceAdjustmentDTO,
    tenantId: string,
    actorUserId: string,
  ) {
    const existing = await prisma.staffShiftLog.findFirst({
      where: { id: logId, tenantId },
      include: { shift: true },
    });
    if (!existing) {
      throw new NotFoundException('Attendance log not found');
    }

    const nextStart =
      dto.adjustedStartTime !== undefined
        ? dto.adjustedStartTime
          ? new Date(dto.adjustedStartTime)
          : null
        : existing.adjustedStartTime;
    const nextEnd =
      dto.adjustedEndTime !== undefined
        ? dto.adjustedEndTime
          ? new Date(dto.adjustedEndTime)
          : null
        : existing.adjustedEndTime;

    const effStart = nextStart ?? existing.actualStartTime;
    const effEnd = nextEnd ?? existing.actualEndTime;
    if (effEnd && effEnd.getTime() <= effStart.getTime()) {
      throw new BadRequestException(
        'Adjusted end time must be after start time',
      );
    }

    const updated = await prisma.staffShiftLog.update({
      where: { id: logId },
      data: {
        ...(dto.adjustedStartTime !== undefined
          ? { adjustedStartTime: nextStart }
          : {}),
        ...(dto.adjustedEndTime !== undefined
          ? { adjustedEndTime: nextEnd }
          : {}),
        ...(dto.adjustedBreakMinutes !== undefined
          ? { adjustedBreakMinutes: dto.adjustedBreakMinutes }
          : {}),
        ...(dto.disturbedSleepMinutes !== undefined
          ? { disturbedSleepMinutes: dto.disturbedSleepMinutes }
          : {}),
        ...(dto.disturbedSleepNotes !== undefined
          ? { disturbedSleepNotes: dto.disturbedSleepNotes }
          : {}),
        ...(dto.attendanceStatus !== undefined
          ? { attendanceStatus: dto.attendanceStatus }
          : {}),
        adjustmentReason: dto.adjustmentReason.trim(),
        adjustedById: actorUserId,
        adjustedAt: new Date(),
      },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        shift: { select: { id: true, startTime: true, endTime: true } },
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'ATTENDANCE_ADJUSTED',
      entityType: 'StaffShiftLog',
      entityId: logId,
      entityLabel: `Attendance Adjusted (${updated.user.fullName})`,
      tenantId,
      userId: actorUserId,
      description: `Attendance adjusted: ${dto.adjustmentReason.trim()}`,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  private async assertCanAccessShiftHandovers(
    shiftId: string,
    tenantId: string,
    actor: AuthenticatedUser,
    requiredPerm: 'rota.read' | 'rota.write',
  ) {
    const shift = await prisma.shift.findFirst({
      where: { id: shiftId, tenantId, deletedAt: null },
      select: { id: true, branchId: true, wingId: true },
    });
    if (!shift) throw new NotFoundException('Shift not found');

    const isAssigned = await prisma.shiftAssignment.findFirst({
      where: { shiftId, userId: actor.userId, deletedAt: null },
      select: { id: true },
    });
    if (isAssigned) return shift;

    const hasPerm = await hasRotaPermission(actor, requiredPerm, this.access);
    if (!hasPerm) {
      throw new ForbiddenException(
        'Only assigned staff or authorized rota managers can access shift handovers.',
      );
    }
    return shift;
  }

  async listShiftHandovers(
    shiftId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertCanAccessShiftHandovers(
      shiftId,
      tenantId,
      actor,
      'rota.read',
    );

    const rows = await prisma.shiftHandover.findMany({
      where: { shiftId, tenantId, deletedAt: null },
      include: {
        authorUser: {
          select: {
            id: true,
            fullName: true,
            role: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((row) => ({
      id: row.id,
      shiftId: row.shiftId,
      staffShiftLogId: row.staffShiftLogId,
      wingId: row.wingId,
      authorUserId: row.authorUserId,
      authorName: row.authorUser.fullName,
      authorRole: row.authorUser.role?.name ?? null,
      handoverType: row.handoverType,
      comment: row.comment,
      missedTasks: row.missedTasks,
      incidentCount: row.incidentCount,
      clinicalFlags: row.clinicalFlags,
      lockedAt: row.lockedAt,
      createdAt: row.createdAt,
    }));
  }

  async createShiftHandover(
    shiftId: string,
    dto: ShiftHandoverCreateDTO,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const shift = await this.assertCanAccessShiftHandovers(
      shiftId,
      tenantId,
      actor,
      'rota.write',
    );

    const created = await prisma.shiftHandover.create({
      data: {
        tenantId,
        branchId: shift.branchId,
        shiftId: shift.id,
        staffShiftLogId: dto.staffShiftLogId ?? null,
        wingId: dto.wingId ?? shift.wingId ?? null,
        authorUserId: actor.userId,
        handoverType: dto.handoverType ?? 'General',
        comment: dto.comment.trim(),
        missedTasks: dto.missedTasks ?? 0,
        incidentCount: dto.incidentCount ?? 0,
        clinicalFlags:
          dto.clinicalFlags !== undefined
            ? toJsonValue(dto.clinicalFlags)
            : undefined,
        lockedAt: new Date(),
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      include: {
        authorUser: { select: { id: true, fullName: true } },
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'SHIFT_HANDOVER_CREATED',
      entityType: 'ShiftHandover',
      entityId: created.id,
      entityLabel: `${created.handoverType} Handover`,
      tenantId,
      userId: actor.userId,
      newValue: toJsonValue(created) as Record<string, unknown>,
    });

    return {
      ...created,
      authorName: created.authorUser.fullName,
    };
  }
}
