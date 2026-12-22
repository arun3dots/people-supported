import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  LockRotaPeriodDTO,
  PublishRotaPeriodDTO,
  UnlockRotaPeriodDTO,
} from '@repo/schema';
import {
  addUkCalendarDaysToKey,
  DEFAULT_RULE_ENFORCEMENT,
  getUkWeekBounds,
  getUkWeekStartDateKey,
} from '@repo/rota-engine';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { AccessClient } from '../../auth-access/integration/access-client';
import { RotaPolicyService } from './rota-policy.service';
import { SafeStaffingService } from './safe-staffing.service';
import { ShiftNotificationService } from './shift-notification.service';
import { assertRotaPermission, verifyBranchInTenant } from './rota-auth.helper';
import {
  notifyPublishedPeriodShifts,
  publishPeriodShiftsTx,
} from './rota-period.helper';

function weekKeyToUtcDate(weekStartDateKey: string): Date {
  const canonicalMonday = getUkWeekStartDateKey(weekStartDateKey);
  return new Date(`${canonicalMonday}T00:00:00.000Z`);
}

@Injectable()
export class RotaPeriodService {
  constructor(
    private readonly policyService: RotaPolicyService,
    private readonly safeStaffingService: SafeStaffingService,
    private readonly auditService: AuditService,
    @Optional() private readonly notificationService?: ShiftNotificationService,
    @Optional() private readonly access?: AccessClient,
  ) {}

  async listPeriods(
    tenantId: string,
    branchId: string,
    from?: string,
    to?: string,
  ) {
    return prisma.rotaPeriod.findMany({
      where: {
        tenantId,
        branchId,
        deletedAt: null,
        ...(from ? { weekStartDate: { gte: weekKeyToUtcDate(from) } } : {}),
        ...(to ? { weekStartDate: { lte: weekKeyToUtcDate(to) } } : {}),
      },
      orderBy: { weekStartDate: 'asc' },
    });
  }

  /**
   * Blocks shift/slot/agency/swap mutations when any UK week overlapped by
   * `[startTime, endTime]` has a `Locked` RotaPeriod.
   */
  async assertPeriodNotLocked(
    tenantId: string,
    branchId: string,
    startTime: Date,
    endTime?: Date,
  ): Promise<void> {
    if (!prisma.rotaPeriod?.findFirst) return;
    const effectiveEnd =
      endTime && endTime.getTime() > startTime.getTime()
        ? new Date(endTime.getTime() - 1)
        : startTime;

    const firstWeekKey = getUkWeekStartDateKey(startTime);
    const lastWeekKey = getUkWeekStartDateKey(effectiveEnd);
    const weekDates: Date[] = [];

    let cursor = firstWeekKey;
    while (cursor <= lastWeekKey) {
      weekDates.push(new Date(`${cursor}T00:00:00.000Z`));
      cursor = addUkCalendarDaysToKey(cursor, 7);
    }

    const locked = await prisma.rotaPeriod.findFirst({
      where: {
        tenantId,
        branchId,
        deletedAt: null,
        status: 'Locked',
        weekStartDate: { in: weekDates },
      },
      select: { id: true, weekStartDate: true },
    });

    if (locked) {
      const weekStr = locked.weekStartDate.toISOString().slice(0, 10);
      throw new ForbiddenException(
        `Rota period starting ${weekStr} is Locked. Unlock it with a reason before modifying shifts.`,
      );
    }
  }

  async publishPeriod(
    tenantId: string,
    branchId: string,
    dto: PublishRotaPeriodDTO,
    actor: AuthenticatedUser,
  ) {
    await verifyBranchInTenant(tenantId, branchId);
    const canonicalWeekKey = getUkWeekStartDateKey(dto.weekStartDate);
    const weekStartDate = new Date(`${canonicalWeekKey}T00:00:00.000Z`);
    const weekBounds = getUkWeekBounds(canonicalWeekKey);

    const existingPeriod = await prisma.rotaPeriod.findFirst({
      where: { tenantId, branchId, weekStartDate, deletedAt: null },
    });
    if (existingPeriod?.status === 'Locked') {
      throw new ForbiddenException(
        'Cannot publish a Locked rota period. Unlock it first.',
      );
    }

    const [policyConfig, gapEvaluation] = await Promise.all([
      this.policyService.getCompliancePolicyConfig(tenantId, branchId),
      this.safeStaffingService.evaluateGaps(tenantId, branchId, {
        from: weekBounds.weekStartKey,
        to: weekBounds.weekEndKey,
        includeDrafts: true,
      }),
    ]);

    const gapEnforcement =
      policyConfig.ruleOverrides?.SAFE_STAFFING_GAP_ON_PUBLISH ??
      DEFAULT_RULE_ENFORCEMENT.SAFE_STAFFING_GAP_ON_PUBLISH;

    const overrideReason = dto.overrideSafeStaffingReason?.trim() || null;
    if (gapEvaluation.totalGaps > 0 && gapEnforcement !== 'Disabled') {
      if (gapEnforcement === 'HardBlock') {
        throw new BadRequestException({
          code: 'SAFE_STAFFING_GAP_BLOCK',
          message: `Cannot publish rota period: ${gapEvaluation.totalGaps} safe-staffing gap(s) detected.`,
          gaps: gapEvaluation.gaps,
        });
      }
      if (gapEnforcement === 'OverrideWithReason') {
        if (!overrideReason || overrideReason.length < 3) {
          throw new BadRequestException({
            code: 'SAFE_STAFFING_GAP_OVERRIDE_REQUIRED',
            message: `${gapEvaluation.totalGaps} safe-staffing gap(s) exist. Provide overrideSafeStaffingReason to publish.`,
            gaps: gapEvaluation.gaps,
          });
        }
        await assertRotaPermission(
          actor,
          'rota.overrideCompliance',
          this.access,
          'Permission rota.overrideCompliance is required to publish with safe-staffing gaps.',
        );
      }
    }

    const result = await publishPeriodShiftsTx({
      tenantId,
      branchId,
      weekStartDate,
      weekStart: weekBounds.start,
      weekEnd: weekBounds.end,
      actorUserId: actor.userId,
      now: new Date(),
    });

    this.emitPeriodAudit(
      'ROTA_PERIOD_PUBLISHED',
      result.period.id,
      canonicalWeekKey,
      tenantId,
      actor.userId,
      {
        description: `Published ${result.publishedShifts.length} draft shift(s) for week ${canonicalWeekKey}`,
        metadata: {
          weekStartDate: canonicalWeekKey,
          publishedShiftCount: result.publishedShifts.length,
          safeStaffingGapCount: gapEvaluation.totalGaps,
          overrideSafeStaffingReason: overrideReason,
        },
        newValue: toJsonValue(result.period) as Record<string, unknown>,
      },
    );

    notifyPublishedPeriodShifts(
      this.notificationService,
      result.publishedShifts,
    );

    return {
      period: result.period,
      publishedShiftCount: result.publishedShifts.length,
      safeStaffingGaps: gapEvaluation,
    };
  }

  async lockPeriod(
    tenantId: string,
    branchId: string,
    dto: LockRotaPeriodDTO,
    actorUserId: string,
  ) {
    await verifyBranchInTenant(tenantId, branchId);
    const canonicalWeekKey = getUkWeekStartDateKey(dto.weekStartDate);
    const weekStartDate = new Date(`${canonicalWeekKey}T00:00:00.000Z`);
    const now = new Date();

    const period = await prisma.rotaPeriod.upsert({
      where: { branchId_weekStartDate: { branchId, weekStartDate } },
      create: {
        tenantId,
        branchId,
        weekStartDate,
        status: 'Locked',
        lockedAt: now,
        lockedById: actorUserId,
        createdById: actorUserId,
        updatedById: actorUserId,
      },
      update: {
        status: 'Locked',
        lockedAt: now,
        lockedById: actorUserId,
        updatedById: actorUserId,
      },
    });

    this.emitPeriodAudit(
      'ROTA_PERIOD_LOCKED',
      period.id,
      canonicalWeekKey,
      tenantId,
      actorUserId,
      { newValue: toJsonValue(period) as Record<string, unknown> },
    );

    return period;
  }

  async unlockPeriod(
    tenantId: string,
    branchId: string,
    dto: UnlockRotaPeriodDTO,
    actorUserId: string,
  ) {
    const canonicalWeekKey = getUkWeekStartDateKey(dto.weekStartDate);
    const weekStartDate = new Date(`${canonicalWeekKey}T00:00:00.000Z`);

    const existing = await prisma.rotaPeriod.findFirst({
      where: { tenantId, branchId, weekStartDate, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Rota period not found');
    if (existing.status !== 'Locked') {
      throw new BadRequestException('Rota period is not currently locked');
    }

    const updated = await prisma.rotaPeriod.update({
      where: { id: existing.id },
      data: {
        status: existing.publishedAt ? 'Published' : 'Draft',
        unlockReason: dto.unlockReason.trim(),
        updatedById: actorUserId,
      },
    });

    this.emitPeriodAudit(
      'ROTA_PERIOD_UNLOCKED',
      updated.id,
      canonicalWeekKey,
      tenantId,
      actorUserId,
      {
        description: `Unlocked rota period ${canonicalWeekKey}: ${dto.unlockReason.trim()}`,
        oldValue: toJsonValue(existing) as Record<string, unknown>,
        newValue: toJsonValue(updated) as Record<string, unknown>,
      },
    );

    return updated;
  }

  private emitPeriodAudit(
    actionType: string,
    entityId: string,
    weekKey: string,
    tenantId: string,
    userId: string,
    extra: {
      description?: string;
      metadata?: Record<string, unknown>;
      oldValue?: Record<string, unknown>;
      newValue?: Record<string, unknown>;
    },
  ): void {
    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType,
      entityType: 'RotaPeriod',
      entityId,
      entityLabel: `Rota Week ${weekKey}`,
      tenantId,
      userId,
      ...extra,
    });
  }
}
