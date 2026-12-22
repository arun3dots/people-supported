import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  CreateCommissionedHoursBudgetDTO,
  SlReconciliationQueryDTO,
  UpdateCommissionedHoursBudgetDTO,
} from '@repo/schema';
import {
  calculateSlReconciliation,
  getUkDayBounds,
  getUkRangeExclusiveEnd,
  type SlReconciliationResult,
  type SlShiftInput,
} from '@repo/rota-engine';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { verifyBranchInTenant } from './rota-auth.helper';
import {
  assembleSlBudgetsWithFallbacks,
  buildBudgetUpdateData,
  buildSlReconciliationCsvContent,
} from './sl-reconciliation.helper';

@Injectable()
export class SlReconciliationService {
  constructor(private readonly auditService: AuditService) {}

  async listBudgets(
    tenantId: string,
    branchId: string,
    filters?: { schemeId?: string; residentId?: string },
  ) {
    return prisma.commissionedHoursBudget.findMany({
      where: {
        tenantId,
        branchId,
        deletedAt: null,
        ...(filters?.schemeId ? { schemeId: filters.schemeId } : {}),
        ...(filters?.residentId ? { residentId: filters.residentId } : {}),
      },
      include: {
        scheme: { select: { id: true, name: true, commissioningLa: true } },
        resident: { select: { id: true, fullName: true } },
      },
      orderBy: { effectiveFrom: 'desc' },
    });
  }

  async createBudget(
    tenantId: string,
    branchId: string,
    dto: CreateCommissionedHoursBudgetDTO,
    actorUserId: string,
  ) {
    await verifyBranchInTenant(tenantId, branchId);
    if (!dto.schemeId && !dto.residentId) {
      throw new BadRequestException(
        'Either schemeId or residentId must be specified for a commissioned hours budget.',
      );
    }

    const effectiveFrom = new Date(dto.effectiveFrom);
    const effectiveTo = dto.effectiveTo ? new Date(dto.effectiveTo) : null;
    if (effectiveTo && effectiveTo.getTime() < effectiveFrom.getTime()) {
      throw new BadRequestException(
        'effectiveTo must be on or after effectiveFrom.',
      );
    }

    const created = await prisma.commissionedHoursBudget.create({
      data: {
        tenantId,
        branchId,
        schemeId: dto.schemeId ?? null,
        residentId: dto.residentId ?? null,
        commissioningLa: dto.commissioningLa ?? null,
        poReference: dto.poReference ?? null,
        effectiveFrom,
        effectiveTo,
        sharedCoreHoursPerWeek: dto.sharedCoreHoursPerWeek ?? 0,
        oneToOneHoursPerWeek: dto.oneToOneHoursPerWeek ?? 0,
        twoToOneHoursPerWeek: dto.twoToOneHoursPerWeek ?? 0,
        sleepInNightsPerWeek: dto.sleepInNightsPerWeek ?? 0,
        wakingNightHoursPerWeek: dto.wakingNightHoursPerWeek ?? 0,
        notes: dto.notes ?? null,
        createdById: actorUserId,
        updatedById: actorUserId,
      },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'COMMISSIONED_BUDGET_CREATED',
      entityType: 'CommissionedHoursBudget',
      entityId: created.id,
      tenantId,
      userId: actorUserId,
      newValue: toJsonValue(created) as Record<string, unknown>,
    });

    return created;
  }

  async updateBudget(
    id: string,
    tenantId: string,
    dto: UpdateCommissionedHoursBudgetDTO,
    actorUserId: string,
  ) {
    const existing = await prisma.commissionedHoursBudget.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Commissioned hours budget not found');
    }

    const updated = await prisma.commissionedHoursBudget.update({
      where: { id },
      data: buildBudgetUpdateData(dto, actorUserId),
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'COMMISSIONED_BUDGET_UPDATED',
      entityType: 'CommissionedHoursBudget',
      entityId: id,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  async deleteBudget(id: string, tenantId: string, actorUserId: string) {
    const existing = await prisma.commissionedHoursBudget.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Commissioned hours budget not found');
    }

    await prisma.commissionedHoursBudget.update({
      where: { id },
      data: { deletedAt: new Date(), deletedById: actorUserId },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'COMMISSIONED_BUDGET_DELETED',
      entityType: 'CommissionedHoursBudget',
      entityId: id,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
    });
  }

  async getReconciliation(
    tenantId: string,
    branchId: string,
    query: Pick<
      SlReconciliationQueryDTO,
      'from' | 'to' | 'schemeId' | 'residentId'
    >,
  ): Promise<SlReconciliationResult> {
    if (query.to < query.from) {
      throw new BadRequestException('End date (to) must be on or after from');
    }

    const periodStart = getUkDayBounds(query.from).start;
    const periodEnd = getUkRangeExclusiveEnd(query.to);

    const [explicitBudgets, schemes, residents, shifts] = await Promise.all([
      prisma.commissionedHoursBudget.findMany({
        where: {
          tenantId,
          branchId,
          deletedAt: null,
          effectiveFrom: { lte: periodEnd },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: periodStart } }],
          ...(query.schemeId ? { schemeId: query.schemeId } : {}),
          ...(query.residentId ? { residentId: query.residentId } : {}),
        },
        include: {
          scheme: { select: { id: true, name: true, commissioningLa: true } },
          resident: { select: { id: true, fullName: true } },
        },
      }),
      prisma.scheme.findMany({
        where: {
          tenantId,
          branchId,
          deletedAt: null,
          ...(query.schemeId ? { id: query.schemeId } : {}),
        },
        select: {
          id: true,
          name: true,
          commissioningLa: true,
          commissionedHours: true,
        },
      }),
      prisma.resident.findMany({
        where: {
          tenantId,
          branchId,
          deletedAt: null,
          status: 'Active',
          ...(query.residentId ? { id: query.residentId } : {}),
        },
        select: {
          id: true,
          fullName: true,
          supportedLivingDetails: true,
        },
      }),
      prisma.shift.findMany({
        where: {
          tenantId,
          branchId,
          deletedAt: null,
          status: { not: 'Cancelled' },
          startTime: { lte: periodEnd },
          endTime: { gte: periodStart },
        },
        select: {
          id: true,
          schemeId: true,
          targetResidentIds: true,
          startTime: true,
          endTime: true,
          status: true,
          shiftCategory: true,
          requiredHeadcount: true,
          breakDurationMinutes: true,
          isBreakPaid: true,
          isSleepIn: true,
          slots: {
            where: { deletedAt: null },
            select: {
              id: true,
              slotStatus: true,
              isSupernumerary: true,
              assignedUserId: true,
              assignedResidentIds: true,
            },
          },
          staffLogs: {
            select: {
              userId: true,
              slotId: true,
              actualStartTime: true,
              actualEndTime: true,
              adjustedStartTime: true,
              adjustedEndTime: true,
              adjustedBreakMinutes: true,
              disturbedSleepMinutes: true,
              attendanceStatus: true,
            },
          },
        },
      }),
    ]);

    const budgets = assembleSlBudgetsWithFallbacks({
      explicitBudgets,
      schemes,
      residents,
      filterSchemeId: query.schemeId,
      filterResidentId: query.residentId,
    });

    const shiftInputs: SlShiftInput[] = shifts.map((s) => ({
      id: s.id,
      schemeId: s.schemeId,
      targetResidentIds: s.targetResidentIds,
      startTime: s.startTime,
      endTime: s.endTime,
      status: s.status,
      shiftCategory: s.shiftCategory,
      requiredHeadcount: s.requiredHeadcount,
      breakDurationMinutes: s.breakDurationMinutes,
      isBreakPaid: s.isBreakPaid,
      isSleepIn: s.isSleepIn,
      slots: s.slots,
      logs: s.staffLogs,
    }));

    return calculateSlReconciliation({
      fromDateKey: query.from,
      toDateKey: query.to,
      budgets,
      shifts: shiftInputs,
    });
  }

  async exportReconciliationCsv(
    tenantId: string,
    branchId: string,
    query: Pick<
      SlReconciliationQueryDTO,
      'from' | 'to' | 'schemeId' | 'residentId'
    >,
    actorUserId: string,
  ): Promise<{ filename: string; content: string; rowCount: number }> {
    const result = await this.getReconciliation(tenantId, branchId, query);
    const csv = buildSlReconciliationCsvContent(result);

    void this.auditService.emit({
      categoryType: 'DATA_ACCESS',
      actionType: 'DATA_EXPORTED',
      entityType: 'CommissionedHoursBudget',
      entityId: branchId,
      tenantId,
      userId: actorUserId,
      description: `Exported Supported Living LA reconciliation CSV (${query.from}..${query.to})`,
      metadata: {
        from: query.from,
        to: query.to,
        rowCount: csv.rowCount,
        format: 'csv',
      },
    });

    return csv;
  }
}
