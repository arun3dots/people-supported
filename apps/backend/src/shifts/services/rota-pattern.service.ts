import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  CreateRotaPatternDTO,
  PreviewApplyRotaPatternDTO,
  RotaPatternSlotDTO,
  UpdateRotaPatternDTO,
} from '@repo/schema';
import {
  type ComplianceEvaluationResult,
  expandRotaPattern,
  getUkDayBounds,
  getUkRangeExclusiveEnd,
} from '@repo/rota-engine';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { RotaComplianceService } from './rota-compliance.service';
import { RotaPeriodService } from './rota-period.service';
import { verifyBranchInTenant } from './rota-auth.helper';
import { applyExpandedPatternShifts } from './rota-pattern-apply.helper';

function mapSlotCreate(slot: RotaPatternSlotDTO) {
  return {
    weekIndex: slot.weekIndex ?? 0,
    dayOfWeek: slot.dayOfWeek,
    startTime: slot.startTime,
    endTime: slot.endTime,
    shiftTypeId: slot.shiftTypeId ?? null,
    shiftCategory: slot.shiftCategory ?? 'SharedCore',
    wingId: slot.wingId ?? null,
    schemeId: slot.schemeId ?? null,
    residentIds: slot.residentIds ?? [],
    operationalRole: slot.operationalRole,
    requiredCount: slot.requiredCount ?? 1,
    defaultUserId: slot.defaultUserId ?? null,
    isNurseInCharge: slot.isNurseInCharge ?? false,
    isShiftLeader: slot.isShiftLeader ?? false,
    requiresNmcPin: slot.requiresNmcPin ?? false,
    requiresMedsCompetent: slot.requiresMedsCompetent ?? false,
    breakMinutes: slot.breakMinutes ?? 0,
    isBreakPaid: slot.isBreakPaid ?? false,
  };
}

@Injectable()
export class RotaPatternService {
  constructor(
    private readonly complianceService: RotaComplianceService,
    private readonly periodService: RotaPeriodService,
    private readonly auditService: AuditService,
  ) {}

  async listPatterns(tenantId: string, branchId: string) {
    return prisma.rotaPattern.findMany({
      where: { tenantId, branchId, deletedAt: null },
      include: {
        wing: { select: { id: true, name: true } },
        scheme: { select: { id: true, name: true } },
        slots: { orderBy: [{ weekIndex: 'asc' }, { dayOfWeek: 'asc' }] },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createPattern(
    tenantId: string,
    branchId: string,
    dto: CreateRotaPatternDTO,
    actorUserId: string,
  ) {
    await verifyBranchInTenant(tenantId, branchId);

    const created = await prisma.rotaPattern.create({
      data: {
        tenantId,
        branchId,
        name: dto.name.trim(),
        cycleWeeks: dto.cycleWeeks ?? 1,
        wingId: dto.wingId ?? null,
        schemeId: dto.schemeId ?? null,
        isActive: dto.isActive ?? true,
        createdById: actorUserId,
        updatedById: actorUserId,
        slots: { create: (dto.slots ?? []).map(mapSlotCreate) },
      },
      include: { slots: true },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'ROTA_PATTERN_CREATED',
      entityType: 'RotaPattern',
      entityId: created.id,
      entityLabel: created.name,
      tenantId,
      userId: actorUserId,
      newValue: toJsonValue(created) as Record<string, unknown>,
    });

    return created;
  }

  async updatePattern(
    id: string,
    tenantId: string,
    dto: UpdateRotaPatternDTO,
    actorUserId: string,
  ) {
    const existing = await prisma.rotaPattern.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { slots: true },
    });
    if (!existing) throw new NotFoundException('Rota pattern not found');

    const updated = await prisma.$transaction(async (tx) => {
      if (dto.slots !== undefined) {
        await tx.rotaPatternSlot.deleteMany({ where: { patternId: id } });
      }
      return tx.rotaPattern.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.cycleWeeks !== undefined
            ? { cycleWeeks: dto.cycleWeeks }
            : {}),
          ...(dto.wingId !== undefined ? { wingId: dto.wingId } : {}),
          ...(dto.schemeId !== undefined ? { schemeId: dto.schemeId } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.slots !== undefined
            ? { slots: { create: dto.slots.map(mapSlotCreate) } }
            : {}),
          updatedById: actorUserId,
        },
        include: { slots: true },
      });
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'ROTA_PATTERN_UPDATED',
      entityType: 'RotaPattern',
      entityId: id,
      entityLabel: updated.name,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  async deletePattern(id: string, tenantId: string, actorUserId: string) {
    const existing = await prisma.rotaPattern.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Rota pattern not found');

    await prisma.rotaPattern.update({
      where: { id },
      data: { deletedAt: new Date(), deletedById: actorUserId },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'ROTA_PATTERN_DELETED',
      entityType: 'RotaPattern',
      entityId: id,
      entityLabel: existing.name,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
    });
  }

  private async buildExpansion(
    id: string,
    tenantId: string,
    dto: PreviewApplyRotaPatternDTO,
  ) {
    if (dto.toDate < dto.fromDate) {
      throw new BadRequestException('toDate must be on or after fromDate');
    }

    const pattern = await prisma.rotaPattern.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { slots: true },
    });
    if (!pattern) throw new NotFoundException('Rota pattern not found');

    const rangeStart = getUkDayBounds(dto.fromDate).start;
    const rangeEnd = getUkRangeExclusiveEnd(dto.toDate);
    const existingShifts = await prisma.shift.findMany({
      where: {
        tenantId,
        branchId: pattern.branchId,
        deletedAt: null,
        status: { not: 'Cancelled' },
        startTime: { lte: rangeEnd },
        endTime: { gte: rangeStart },
      },
      select: {
        id: true,
        wingId: true,
        schemeId: true,
        startTime: true,
        endTime: true,
        shiftCategory: true,
        targetResidentIds: true,
      },
    });

    const expanded = expandRotaPattern({
      pattern,
      fromDateKey: dto.fromDate,
      toDateKey: dto.toDate,
      anchorWeekStartKey: dto.anchorWeekStartDate,
      existingShifts,
    });

    return { pattern, expanded, rangeStart, rangeEnd };
  }

  async previewPattern(
    id: string,
    tenantId: string,
    dto: PreviewApplyRotaPatternDTO,
    actorUserId: string,
  ) {
    const { pattern, expanded } = await this.buildExpansion(id, tenantId, dto);
    const complianceByKey: Record<string, ComplianceEvaluationResult> = {};

    for (const shift of expanded.shifts) {
      if (dto.skipDuplicates && shift.duplicateConflictShiftIds.length > 0) {
        continue;
      }
      for (const slot of shift.slots) {
        if (!slot.assignedUserId) continue;
        const key = `${shift.ukDateKey}:${shift.templateSlotId}:${slot.slotIndex}`;
        complianceByKey[key] = await this.complianceService.evaluateCandidate({
          tenantId,
          branchId: pattern.branchId,
          userId: slot.assignedUserId,
          actorUserId,
          slot: {
            startTime: shift.startTime,
            endTime: shift.endTime,
            shiftCategory: shift.shiftCategory,
            operationalRole: slot.operationalRole,
            requiresNmcPin: slot.requiresNmcPin,
            requiresMedsCompetent: slot.requiresMedsCompetent,
            breakDurationMinutes: shift.breakDurationMinutes,
            isBreakPaid: shift.isBreakPaid,
            isSleepIn: shift.isSleepIn,
            residentIds: slot.assignedResidentIds,
          },
        });
      }
    }

    return { ...expanded, compliancePreview: complianceByKey };
  }

  async applyPattern(
    id: string,
    tenantId: string,
    dto: PreviewApplyRotaPatternDTO,
    actor: AuthenticatedUser,
  ) {
    const { pattern, expanded, rangeStart, rangeEnd } =
      await this.buildExpansion(id, tenantId, dto);

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      pattern.branchId,
      rangeStart,
      rangeEnd,
    );

    const applied = await applyExpandedPatternShifts({
      tenantId,
      branchId: pattern.branchId,
      patternId: pattern.id,
      patternName: pattern.name,
      expanded,
      dto,
      actor,
      complianceService: this.complianceService,
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'ROTA_PATTERN_APPLIED',
      entityType: 'RotaPattern',
      entityId: pattern.id,
      entityLabel: pattern.name,
      tenantId,
      userId: actor.userId,
      description: `Applied rolling pattern "${pattern.name}" (${dto.fromDate}..${dto.toDate}): ${applied.createdShiftIds.length} shifts created`,
      metadata: {
        fromDate: dto.fromDate,
        toDate: dto.toDate,
        createdShiftsCount: applied.createdShiftIds.length,
        skippedDuplicatesCount: applied.skippedDuplicatesCount,
        unassignedDueToHardBlockCount: applied.unassignedDueToHardBlock.length,
      },
    });

    return {
      patternId: pattern.id,
      createdShiftsCount: applied.createdShiftIds.length,
      ...applied,
    };
  }
}
