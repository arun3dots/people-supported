import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import type { Prisma } from '@repo/db';
import {
  type CandidateSlotInput,
  type ComplianceEvaluationResult,
  evaluateAssignmentCompliance,
  isRnOperationalRole,
} from '@repo/rota-engine';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { AccessClient } from '../../auth-access/integration/access-client';
import { RotaPolicyService } from './rota-policy.service';
import { assertRotaPermission } from './rota-auth.helper';
import {
  hydrateCandidateResidents,
  hydrateCandidateStaffWithHealth,
} from './rota-compliance-loader.helper';

export interface EvaluateCandidateParams {
  tenantId: string;
  branchId: string;
  userId: string;
  actorUserId?: string;
  slot: {
    shiftId?: string;
    startTime: Date;
    endTime: Date;
    shiftCategory?: string | null;
    careType?: string | null;
    operationalRole?: string | null;
    requiresNmcPin?: boolean;
    requiresMedsCompetent?: boolean;
    breakDurationMinutes?: number;
    isBreakPaid?: boolean;
    isSleepIn?: boolean;
    residentIds?: readonly string[];
  };
}

export interface EnforceComplianceParams extends EvaluateCandidateParams {
  actor?: AuthenticatedUser;
  overrideReason?: string | null;
  contextLabel?: string;
}

export interface EnforcedComplianceOutcome {
  result: ComplianceEvaluationResult;
  flagCompliance: boolean;
  complianceSnapshot: Prisma.InputJsonValue;
  overrideReason: string | null;
  overrideById: string | null;
}

@Injectable()
export class RotaComplianceService {
  constructor(
    private readonly policyService: RotaPolicyService,
    private readonly auditService: AuditService,
    @Optional() private readonly access?: AccessClient,
  ) {}

  async evaluateCandidate(
    params: EvaluateCandidateParams,
  ): Promise<ComplianceEvaluationResult> {
    const [policy, hydrated, residents] = await Promise.all([
      this.policyService.getCompliancePolicyConfig(
        params.tenantId,
        params.branchId,
      ),
      hydrateCandidateStaffWithHealth(
        params.tenantId,
        params.userId,
        params.slot.startTime,
      ),
      hydrateCandidateResidents(params.tenantId, params.slot.residentIds ?? []),
    ]);

    const { staff, healthClearance } = hydrated;
    const requiresNmcPin =
      params.slot.requiresNmcPin ??
      isRnOperationalRole(params.slot.operationalRole);

    const candidateSlot: CandidateSlotInput = {
      shiftId: params.slot.shiftId,
      startTime: params.slot.startTime,
      endTime: params.slot.endTime,
      shiftCategory: params.slot.shiftCategory,
      careType: params.slot.careType,
      operationalRole: params.slot.operationalRole,
      requiresNmcPin,
      requiresMedsCompetent: params.slot.requiresMedsCompetent,
      breakDurationMinutes:
        params.slot.breakDurationMinutes ?? policy.defaultBreakMinutes,
      isBreakPaid: params.slot.isBreakPaid ?? policy.breaksPaid,
      isSleepIn:
        params.slot.isSleepIn ?? params.slot.shiftCategory === 'SleepIn',
      residents,
    };

    const evaluated = evaluateAssignmentCompliance({
      staff,
      slot: candidateSlot,
      policy,
      actorUserId: params.actorUserId,
    });

    if (healthClearance && healthClearance.status !== 'Cleared') {
      const finding = {
        code: 'CREDENTIAL_EXPIRING_SOON' as const,
        level: 'Advisory' as const,
        message: `${staff.fullName} has occupational health clearance status "${healthClearance.status}"${healthClearance.notes ? ` (${healthClearance.notes})` : ''}.`,
        metadata: {
          credentialType: 'HealthClearance',
          status: healthClearance.status,
          notes: healthClearance.notes,
        },
      };
      return {
        ...evaluated,
        advisories: [...evaluated.advisories, finding],
        findings: [...evaluated.findings, finding],
      };
    }

    return evaluated;
  }

  /**
   * Enforces the 3-tier CQC Reg 18 & UK employment compliance policy on any
   * rota assignment mutation.
   * - HardBlock: always rejected with HTTP 400.
   * - OverrideWithReason: requires explicit overrideReason (>=3 chars) AND
   *   `rota.overrideCompliance` permission, and emits an audit event.
   * - Advisory (including Manager self-assignment when policy allows): succeeds
   *   and records snapshot/audit metadata.
   */
  async enforceCompliance(
    params: EnforceComplianceParams,
  ): Promise<EnforcedComplianceOutcome> {
    const actorUserId = params.actor?.userId ?? params.actorUserId;
    const result = await this.evaluateCandidate({
      ...params,
      actorUserId,
    });

    if (result.hardBlocks.length > 0) {
      throw new BadRequestException({
        code: 'COMPLIANCE_HARD_BLOCK',
        message: result.hardBlocks.map((b) => b.message).join(' '),
        hardBlocks: result.hardBlocks,
        overridesRequired: result.overridesRequired,
        advisories: result.advisories,
      });
    }

    const trimmedReason = params.overrideReason?.trim() || null;
    let overrideById: string | null = null;

    if (result.overridesRequired.length > 0) {
      if (!trimmedReason || trimmedReason.length < 3) {
        throw new BadRequestException({
          code: 'COMPLIANCE_OVERRIDE_REQUIRED',
          message:
            'Compliance override reason is required: ' +
            result.overridesRequired.map((o) => o.message).join(' '),
          hardBlocks: [],
          overridesRequired: result.overridesRequired,
          advisories: result.advisories,
        });
      }

      if (params.actor) {
        await assertRotaPermission(
          params.actor,
          'rota.overrideCompliance',
          this.access,
          'Permission rota.overrideCompliance is required to override compliance warnings.',
        );
      }

      overrideById = actorUserId ?? null;

      void this.auditService.emit({
        categoryType: 'STAFF_ACTIVITY',
        actionType: 'ROTA_COMPLIANCE_OVERRIDDEN',
        entityType: 'ShiftRoleSlot',
        entityId: params.slot.shiftId ?? params.userId,
        entityLabel: params.contextLabel ?? 'Rota Compliance Override',
        tenantId: params.tenantId,
        userId: actorUserId ?? params.userId,
        description: `Compliance override applied: ${trimmedReason}`,
        metadata: {
          staffUserId: params.userId,
          overrideReason: trimmedReason,
          overriddenCodes: result.overridesRequired.map((o) => o.code),
        },
      });
    }

    const isSelfAssigned = result.advisories.some(
      (a) => a.code === 'MANAGER_SELF_ASSIGNMENT',
    );
    if (isSelfAssigned && actorUserId) {
      void this.auditService.emit({
        categoryType: 'STAFF_ACTIVITY',
        actionType: 'ROTA_MANAGER_SELF_ASSIGNED',
        entityType: 'ShiftRoleSlot',
        entityId: params.slot.shiftId ?? params.userId,
        entityLabel: params.contextLabel ?? 'Manager Self-Assignment',
        tenantId: params.tenantId,
        userId: actorUserId,
        description: 'Manager or Clinical Lead self-assigned onto shift slot',
        metadata: {
          shiftId: params.slot.shiftId ?? null,
          operationalRole: params.slot.operationalRole ?? null,
        },
      });
    }

    const flagCompliance =
      result.overridesRequired.length > 0 || result.advisories.length > 0;
    const complianceSnapshot = toJsonValue({
      evaluatedAt: new Date().toISOString(),
      allowed: result.allowed,
      requiresOverrideReason: result.requiresOverrideReason,
      overrideReason: trimmedReason,
      overrideById,
      hardBlocks: result.hardBlocks,
      overridesRequired: result.overridesRequired,
      advisories: result.advisories,
    });

    return {
      result,
      flagCompliance,
      complianceSnapshot,
      overrideReason: trimmedReason,
      overrideById,
    };
  }
}
