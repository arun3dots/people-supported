import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  CreateShiftScheduleDTO,
  UpdateShiftScheduleDTO,
} from '@repo/schema';
import { mapLegacyCareTypeToCategory } from '@repo/rota-engine';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { RotaComplianceService } from './rota-compliance.service';
import { RotaPeriodService } from './rota-period.service';
import { ShiftNotificationService } from './shift-notification.service';
import {
  createShiftsOccurrencesTx,
  findShiftsOverlappingRange,
  notifyShiftTimingUpdated,
  softDeleteShiftCascadeTx,
} from './shift-crud-delete.helper';
import {
  buildSlotDraftsFromCreateDto,
  cleanNullableId,
  enforceCreateOccurrencesCompliance,
  expandShiftOccurrences,
} from './shift-crud.helper';
import {
  buildShiftUpdateData,
  replaceShiftSlotsOnUpdate,
  SHIFT_FULL_INCLUDE,
  validateExistingSlotsComplianceOnTimingChange,
} from './shift-crud-update.helper';

@Injectable()
export class ShiftCrudService {
  constructor(
    private readonly complianceService: RotaComplianceService,
    private readonly periodService: RotaPeriodService,
    private readonly auditService: AuditService,
    @Optional() private readonly notificationService?: ShiftNotificationService,
  ) {}

  async create(
    dto: CreateShiftScheduleDTO,
    tenantId: string,
    branchId: string,
    actor: AuthenticatedUser,
  ) {
    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestException('Valid startTime and endTime are required');
    }
    if (end.getTime() <= start.getTime()) {
      throw new BadRequestException('Shift endTime must be after startTime');
    }

    const occurrences = expandShiftOccurrences(
      start,
      end,
      dto.repeatUntil,
      dto.repeatDays,
    );
    await this.periodService.assertPeriodNotLocked(
      tenantId,
      branchId,
      occurrences[0].startTime,
      occurrences[occurrences.length - 1].endTime,
    );

    const wingId = cleanNullableId(dto.wingId ?? dto.unitId);
    const schemeId = cleanNullableId(dto.schemeId);
    const roomId = cleanNullableId(dto.roomId);
    const typeId = cleanNullableId(dto.typeId);
    const shiftCategory =
      dto.shiftCategory ?? mapLegacyCareTypeToCategory(dto.careType);
    const isSleepIn = dto.isSleepIn ?? shiftCategory === 'SleepIn';
    const targetResidentIds = Array.from(
      new Set(
        [...(dto.targetResidentIds ?? []), ...(dto.residentIds ?? [])].filter(
          Boolean,
        ),
      ),
    );
    const slotDrafts = buildSlotDraftsFromCreateDto(dto, targetResidentIds);

    const complianceMap = await enforceCreateOccurrencesCompliance({
      tenantId,
      branchId,
      occurrences,
      slotDrafts,
      shiftCategory,
      careType: dto.careType,
      breakDurationMinutes: dto.breakDurationMinutes ?? 0,
      isBreakPaid: dto.isBreakPaid ?? false,
      isSleepIn,
      actor,
      complianceService: this.complianceService,
    });

    const createdShifts = await createShiftsOccurrencesTx({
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
      actorUserId: actor.userId,
    });

    const primary = createdShifts[0];
    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'CREATE',
      entityType: 'Shift',
      entityId: primary.id,
      tenantId,
      userId: actor.userId,
      description: `Created ${createdShifts.length} shift(s)`,
      newValue: toJsonValue(primary) as Record<string, unknown>,
    });

    return createdShifts.length === 1 ? primary : createdShifts;
  }

  findAll(
    tenantId: string,
    branchId?: string,
    from?: Date,
    to?: Date,
    wingId?: string,
    schemeId?: string,
  ) {
    return findShiftsOverlappingRange({
      tenantId,
      branchId,
      from,
      to,
      wingId,
      schemeId,
    });
  }

  async update(
    id: string,
    dto: UpdateShiftScheduleDTO,
    tenantId: string,
    actor: AuthenticatedUser,
    branchId?: string,
  ) {
    const existing = await prisma.shift.findFirst({
      where: {
        id,
        tenantId,
        deletedAt: null,
        ...(branchId ? { branchId } : {}),
      },
      include: { slots: { where: { deletedAt: null } } },
    });
    if (!existing) throw new NotFoundException('Shift not found');

    const nextStart = dto.startTime
      ? new Date(dto.startTime)
      : existing.startTime;
    const nextEnd = dto.endTime ? new Date(dto.endTime) : existing.endTime;
    if (nextEnd.getTime() <= nextStart.getTime()) {
      throw new BadRequestException('Shift endTime must be after startTime');
    }

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      existing.branchId,
      existing.startTime,
      existing.endTime,
    );
    await this.periodService.assertPeriodNotLocked(
      tenantId,
      existing.branchId,
      nextStart,
      nextEnd,
    );

    const nextCategory =
      dto.shiftCategory ??
      (dto.careType !== undefined
        ? mapLegacyCareTypeToCategory(dto.careType)
        : existing.shiftCategory);
    const nextTargetResidents =
      dto.targetResidentIds !== undefined || dto.residentIds !== undefined
        ? Array.from(
            new Set(
              [
                ...(dto.targetResidentIds ?? []),
                ...(dto.residentIds ?? []),
              ].filter(Boolean),
            ),
          )
        : existing.targetResidentIds;

    const timingChanged =
      nextStart.getTime() !== existing.startTime.getTime() ||
      nextEnd.getTime() !== existing.endTime.getTime();

    if (dto.slots !== undefined || dto.userIds !== undefined) {
      await replaceShiftSlotsOnUpdate({
        shiftId: existing.id,
        tenantId,
        branchId: existing.branchId,
        nextStart,
        nextEnd,
        nextCategory,
        careType: dto.careType ?? existing.careType,
        breakDurationMinutes:
          dto.breakDurationMinutes ?? existing.breakDurationMinutes,
        isBreakPaid: dto.isBreakPaid ?? existing.isBreakPaid,
        isSleepIn: dto.isSleepIn ?? existing.isSleepIn,
        targetResidentIds: nextTargetResidents,
        existingSlots: existing.slots,
        dto,
        actor,
        complianceService: this.complianceService,
      });
    } else if (timingChanged) {
      await validateExistingSlotsComplianceOnTimingChange({
        shiftId: existing.id,
        tenantId,
        branchId: existing.branchId,
        nextStart,
        nextEnd,
        nextCategory,
        careType: dto.careType ?? existing.careType,
        breakDurationMinutes:
          dto.breakDurationMinutes ?? existing.breakDurationMinutes,
        isBreakPaid: dto.isBreakPaid ?? existing.isBreakPaid,
        isSleepIn: dto.isSleepIn ?? existing.isSleepIn,
        targetResidentIds: nextTargetResidents,
        overrideReason: dto.overrideReason,
        slots: existing.slots,
        actor,
        complianceService: this.complianceService,
      });
    }

    const updated = await prisma.shift.update({
      where: { id: existing.id },
      data: buildShiftUpdateData({
        dto,
        nextStart,
        nextEnd,
        nextCategory,
        nextTargetResidents,
        timingChanged,
        actorUserId: actor.userId,
      }),
      include: SHIFT_FULL_INCLUDE,
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'UPDATE',
      entityType: 'Shift',
      entityId: id,
      tenantId,
      userId: actor.userId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    if (timingChanged) {
      notifyShiftTimingUpdated({
        notificationService: this.notificationService,
        updated,
        previousEndTime: existing.endTime,
        nextEnd,
      });
    }

    return updated;
  }

  async delete(
    id: string,
    tenantId: string,
    actorUserId: string,
    branchId?: string,
  ): Promise<void> {
    const existing = await prisma.shift.findFirst({
      where: {
        id,
        tenantId,
        deletedAt: null,
        ...(branchId ? { branchId } : {}),
      },
    });
    if (!existing) throw new NotFoundException('Shift not found');

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      existing.branchId,
      existing.startTime,
      existing.endTime,
    );

    await softDeleteShiftCascadeTx(id, actorUserId);

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'DELETE',
      entityType: 'Shift',
      entityId: id,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
    });
  }
}
