import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  CreateSafeStaffingRuleDTO,
  RoleRequirementDTO,
  SafeStaffingGapQueryDTO,
  UpdateSafeStaffingRuleDTO,
} from '@repo/schema';
import {
  evaluateSafeStaffing,
  getUkDayBounds,
  getUkRangeExclusiveEnd,
  type SafeStaffingEvaluationResult,
  type SafeStaffingRuleInput,
  type SafeStaffingShiftInput,
} from '@repo/rota-engine';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { RotaPolicyService } from './rota-policy.service';
import { verifyBranchInTenant } from './rota-auth.helper';

function parseRoleRequirements(raw: unknown): RoleRequirementDTO[] {
  if (!Array.isArray(raw)) return [];
  return raw as RoleRequirementDTO[];
}

@Injectable()
export class SafeStaffingService {
  constructor(
    private readonly policyService: RotaPolicyService,
    private readonly auditService: AuditService,
  ) {}

  async listRules(tenantId: string, branchId: string, wingId?: string) {
    return prisma.safeStaffingRule.findMany({
      where: {
        tenantId,
        branchId,
        deletedAt: null,
        ...(wingId ? { wingId } : {}),
      },
      include: {
        wing: { select: { id: true, name: true, careSettingOverride: true } },
        scheme: { select: { id: true, name: true } },
        resident: { select: { id: true, fullName: true } },
      },
      orderBy: [{ wingId: 'asc' }, { shiftBand: 'asc' }, { name: 'asc' }],
    });
  }

  async createRule(
    tenantId: string,
    branchId: string,
    dto: CreateSafeStaffingRuleDTO,
    actorUserId: string,
  ) {
    await verifyBranchInTenant(tenantId, branchId);

    const created = await prisma.safeStaffingRule.create({
      data: {
        tenantId,
        branchId,
        schemeId: dto.schemeId ?? null,
        wingId: dto.wingId ?? null,
        residentId: dto.residentId ?? null,
        name: dto.name.trim(),
        dayOfWeek: dto.dayOfWeek ?? null,
        shiftBand: dto.shiftBand,
        startTime: dto.startTime,
        endTime: dto.endTime,
        shiftCategory: dto.shiftCategory,
        minStaffCount: dto.minStaffCount,
        roleRequirements: toJsonValue(dto.roleRequirements ?? []),
        weeklyCommissionedHours: dto.weeklyCommissionedHours ?? null,
        isActive: dto.isActive ?? true,
        createdById: actorUserId,
        updatedById: actorUserId,
      },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'SAFE_STAFFING_RULE_CREATED',
      entityType: 'SafeStaffingRule',
      entityId: created.id,
      entityLabel: created.name,
      tenantId,
      userId: actorUserId,
      newValue: toJsonValue(created) as Record<string, unknown>,
    });

    return created;
  }

  async updateRule(
    id: string,
    tenantId: string,
    dto: UpdateSafeStaffingRuleDTO,
    actorUserId: string,
  ) {
    const existing = await prisma.safeStaffingRule.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Safe staffing rule not found');
    }

    const updated = await prisma.safeStaffingRule.update({
      where: { id },
      data: {
        ...(dto.schemeId !== undefined ? { schemeId: dto.schemeId } : {}),
        ...(dto.wingId !== undefined ? { wingId: dto.wingId } : {}),
        ...(dto.residentId !== undefined ? { residentId: dto.residentId } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.dayOfWeek !== undefined ? { dayOfWeek: dto.dayOfWeek } : {}),
        ...(dto.shiftBand !== undefined ? { shiftBand: dto.shiftBand } : {}),
        ...(dto.startTime !== undefined ? { startTime: dto.startTime } : {}),
        ...(dto.endTime !== undefined ? { endTime: dto.endTime } : {}),
        ...(dto.shiftCategory !== undefined
          ? { shiftCategory: dto.shiftCategory }
          : {}),
        ...(dto.minStaffCount !== undefined
          ? { minStaffCount: dto.minStaffCount }
          : {}),
        ...(dto.roleRequirements !== undefined
          ? { roleRequirements: toJsonValue(dto.roleRequirements) }
          : {}),
        ...(dto.weeklyCommissionedHours !== undefined
          ? { weeklyCommissionedHours: dto.weeklyCommissionedHours }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        updatedById: actorUserId,
      },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'SAFE_STAFFING_RULE_UPDATED',
      entityType: 'SafeStaffingRule',
      entityId: id,
      entityLabel: updated.name,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  async deleteRule(id: string, tenantId: string, actorUserId: string) {
    const existing = await prisma.safeStaffingRule.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Safe staffing rule not found');
    }

    await prisma.safeStaffingRule.update({
      where: { id },
      data: { deletedAt: new Date(), deletedById: actorUserId },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'SAFE_STAFFING_RULE_DELETED',
      entityType: 'SafeStaffingRule',
      entityId: id,
      entityLabel: existing.name,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
    });
  }

  async evaluateGaps(
    tenantId: string,
    branchId: string,
    query: Pick<SafeStaffingGapQueryDTO, 'from' | 'to' | 'includeDrafts'>,
  ): Promise<SafeStaffingEvaluationResult> {
    if (query.to < query.from) {
      throw new BadRequestException('End date (to) must be on or after from');
    }

    const fromStart = getUkDayBounds(query.from).start;
    const toEndExclusive = getUkRangeExclusiveEnd(query.to);
    // Include +12h buffer for overnight shifts starting on `to` day
    const fetchEnd = new Date(toEndExclusive.getTime() + 12 * 60 * 60 * 1000);
    const fetchStart = new Date(fromStart.getTime() - 12 * 60 * 60 * 1000);

    const [policyMeta, rules, shifts] = await Promise.all([
      this.policyService.getPolicyForBranch(tenantId, branchId),
      prisma.safeStaffingRule.findMany({
        where: { tenantId, branchId, deletedAt: null, isActive: true },
      }),
      prisma.shift.findMany({
        where: {
          tenantId,
          branchId,
          deletedAt: null,
          status: query.includeDrafts
            ? { in: ['Draft', 'Published'] }
            : 'Published',
          startTime: { lte: fetchEnd },
          endTime: { gte: fetchStart },
        },
        select: {
          id: true,
          wingId: true,
          schemeId: true,
          startTime: true,
          endTime: true,
          status: true,
          shiftCategory: true,
          careType: true,
          requiredHeadcount: true,
          targetResidentIds: true,
          slots: {
            where: { deletedAt: null },
            select: {
              id: true,
              operationalRole: true,
              slotStatus: true,
              isNurseInCharge: true,
              isShiftLeader: true,
              isSupernumerary: true,
              requiresNmcPin: true,
              requiresMedsCompetent: true,
              assignedUserId: true,
              agencyBookingId: true,
              assignedResidentIds: true,
            },
          },
        },
      }),
    ]);

    const ruleInputs: SafeStaffingRuleInput[] = rules.map((r) => ({
      id: r.id,
      name: r.name,
      wingId: r.wingId,
      schemeId: r.schemeId,
      residentId: r.residentId,
      dayOfWeek: r.dayOfWeek,
      shiftBand: r.shiftBand,
      startTime: r.startTime,
      endTime: r.endTime,
      shiftCategory: r.shiftCategory,
      minStaffCount: r.minStaffCount,
      roleRequirements: parseRoleRequirements(r.roleRequirements),
      isActive: r.isActive,
    }));

    const shiftInputs: SafeStaffingShiftInput[] = shifts.map((s) => ({
      id: s.id,
      wingId: s.wingId,
      schemeId: s.schemeId,
      startTime: s.startTime,
      endTime: s.endTime,
      status: s.status,
      shiftCategory: s.shiftCategory,
      careType: s.careType,
      requiredHeadcount: s.requiredHeadcount,
      targetResidentIds: s.targetResidentIds,
      slots: s.slots,
    }));

    return evaluateSafeStaffing({
      branchCareSetting: policyMeta.careSetting,
      fromDateKey: query.from,
      toDateKey: query.to,
      rules: ruleInputs,
      shifts: shiftInputs,
      wings: policyMeta.wings.map((w) => ({
        id: w.id,
        name: w.name,
        careSettingOverride: w.careSettingOverride,
      })),
      includeDrafts: query.includeDrafts ?? true,
    });
  }
}
