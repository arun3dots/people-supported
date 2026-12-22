import { Injectable, NotFoundException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  BranchCareSettingDTO,
  UpdateBranchRotaPolicyDTO,
  WingCareSettingOverrideDTO,
} from '@repo/schema';
import {
  type BranchCompliancePolicy,
  DEFAULT_BRANCH_COMPLIANCE_POLICY,
  DEFAULT_RULE_ENFORCEMENT,
  getDefaultOperationalRolesForSetting,
  getSettingTerminology,
  resolveEffectiveWingSetting,
} from '@repo/rota-engine';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { verifyBranchInTenant } from './rota-auth.helper';
import {
  normalizeCareSetting,
  parseCustomRoles,
  parseRuleOverrides,
  type ResolvedBranchRotaPolicy,
} from './rota-policy.types';

export type { ResolvedBranchRotaPolicy };

@Injectable()
export class RotaPolicyService {
  constructor(private readonly auditService: AuditService) {}

  async getPolicyForBranch(
    tenantId: string,
    branchId: string,
  ): Promise<ResolvedBranchRotaPolicy> {
    const branch = await prisma.branch.findFirst({
      where: { id: branchId, tenantId, deletedAt: null },
      select: {
        id: true,
        name: true,
        careSetting: true,
        latitude: true,
        longitude: true,
        geofenceRadiusMeters: true,
        tenant: { select: { careHomeType: true } },
        rotaPolicy: true,
        wings: {
          where: { deletedAt: null },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            careSettingOverride: true,
            latitude: true,
            longitude: true,
            geofenceRadiusMeters: true,
          },
        },
      },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found for this tenant');
    }

    const careSetting = normalizeCareSetting(
      branch.careSetting,
      branch.tenant?.careHomeType,
    );
    const dbPolicy = branch.rotaPolicy;

    return {
      branchId: branch.id,
      branchName: branch.name,
      careSetting,
      terminology: getSettingTerminology(careSetting),
      defaultOperationalRoles:
        getDefaultOperationalRolesForSetting(careSetting),
      customOperationalRoles: parseCustomRoles(
        dbPolicy?.customOperationalRoles,
      ),
      defaultRuleEnforcement: DEFAULT_RULE_ENFORCEMENT,
      policy: {
        id: dbPolicy?.id ?? null,
        earlyClockInMinutes:
          dbPolicy?.earlyClockInMinutes ??
          DEFAULT_BRANCH_COMPLIANCE_POLICY.earlyClockInMinutes ??
          15,
        lateClockInGraceMinutes:
          dbPolicy?.lateClockInGraceMinutes ??
          DEFAULT_BRANCH_COMPLIANCE_POLICY.lateClockInGraceMinutes ??
          30,
        requireGeofence: dbPolicy?.requireGeofence ?? false,
        allowManagerSelfAssign:
          dbPolicy?.allowManagerSelfAssign ??
          DEFAULT_BRANCH_COMPLIANCE_POLICY.allowManagerSelfAssign,
        defaultBreakMinutes:
          dbPolicy?.defaultBreakMinutes ??
          DEFAULT_BRANCH_COMPLIANCE_POLICY.defaultBreakMinutes ??
          30,
        breaksPaid:
          dbPolicy?.breaksPaid ??
          DEFAULT_BRANCH_COMPLIANCE_POLICY.breaksPaid ??
          false,
        ruleOverrides: parseRuleOverrides(dbPolicy?.ruleOverrides),
      },
      geofence: {
        latitude: branch.latitude ?? null,
        longitude: branch.longitude ?? null,
        geofenceRadiusMeters: branch.geofenceRadiusMeters ?? null,
      },
      wings: branch.wings.map((w) => ({
        id: w.id,
        name: w.name,
        careSettingOverride: w.careSettingOverride ?? null,
        effectiveCareSetting: resolveEffectiveWingSetting(
          careSetting,
          w.careSettingOverride,
        ),
        latitude: w.latitude ?? null,
        longitude: w.longitude ?? null,
        geofenceRadiusMeters: w.geofenceRadiusMeters ?? null,
      })),
    };
  }

  async getCompliancePolicyConfig(
    tenantId: string,
    branchId: string,
  ): Promise<BranchCompliancePolicy & { requireGeofence: boolean }> {
    const dbPolicy = await prisma.branchRotaPolicy.findFirst({
      where: { tenantId, branchId, deletedAt: null },
    });
    return {
      ...DEFAULT_BRANCH_COMPLIANCE_POLICY,
      ruleOverrides: parseRuleOverrides(dbPolicy?.ruleOverrides),
      allowManagerSelfAssign:
        dbPolicy?.allowManagerSelfAssign ??
        DEFAULT_BRANCH_COMPLIANCE_POLICY.allowManagerSelfAssign,
      earlyClockInMinutes:
        dbPolicy?.earlyClockInMinutes ??
        DEFAULT_BRANCH_COMPLIANCE_POLICY.earlyClockInMinutes ??
        15,
      lateClockInGraceMinutes:
        dbPolicy?.lateClockInGraceMinutes ??
        DEFAULT_BRANCH_COMPLIANCE_POLICY.lateClockInGraceMinutes ??
        30,
      defaultBreakMinutes:
        dbPolicy?.defaultBreakMinutes ??
        DEFAULT_BRANCH_COMPLIANCE_POLICY.defaultBreakMinutes ??
        30,
      breaksPaid:
        dbPolicy?.breaksPaid ??
        DEFAULT_BRANCH_COMPLIANCE_POLICY.breaksPaid ??
        false,
      requireGeofence: dbPolicy?.requireGeofence ?? false,
    };
  }

  async updatePolicy(
    tenantId: string,
    branchId: string,
    dto: UpdateBranchRotaPolicyDTO,
    actorUserId: string,
  ): Promise<ResolvedBranchRotaPolicy> {
    await verifyBranchInTenant(tenantId, branchId);
    const existing = await prisma.branchRotaPolicy.findFirst({
      where: { branchId, tenantId },
    });

    const saved = await prisma.branchRotaPolicy.upsert({
      where: { branchId },
      create: {
        tenantId,
        branchId,
        earlyClockInMinutes: dto.earlyClockInMinutes ?? 15,
        lateClockInGraceMinutes: dto.lateClockInGraceMinutes ?? 30,
        requireGeofence: dto.requireGeofence ?? false,
        allowManagerSelfAssign: dto.allowManagerSelfAssign ?? true,
        defaultBreakMinutes: dto.defaultBreakMinutes ?? 30,
        breaksPaid: dto.breaksPaid ?? false,
        ruleOverrides:
          dto.ruleOverrides !== undefined
            ? toJsonValue(dto.ruleOverrides)
            : undefined,
        customOperationalRoles:
          dto.customOperationalRoles !== undefined
            ? toJsonValue(dto.customOperationalRoles)
            : undefined,
        createdById: actorUserId,
        updatedById: actorUserId,
      },
      update: {
        ...(dto.earlyClockInMinutes !== undefined
          ? { earlyClockInMinutes: dto.earlyClockInMinutes }
          : {}),
        ...(dto.lateClockInGraceMinutes !== undefined
          ? { lateClockInGraceMinutes: dto.lateClockInGraceMinutes }
          : {}),
        ...(dto.requireGeofence !== undefined
          ? { requireGeofence: dto.requireGeofence }
          : {}),
        ...(dto.allowManagerSelfAssign !== undefined
          ? { allowManagerSelfAssign: dto.allowManagerSelfAssign }
          : {}),
        ...(dto.defaultBreakMinutes !== undefined
          ? { defaultBreakMinutes: dto.defaultBreakMinutes }
          : {}),
        ...(dto.breaksPaid !== undefined ? { breaksPaid: dto.breaksPaid } : {}),
        ...(dto.ruleOverrides !== undefined
          ? { ruleOverrides: toJsonValue(dto.ruleOverrides) }
          : {}),
        ...(dto.customOperationalRoles !== undefined
          ? { customOperationalRoles: toJsonValue(dto.customOperationalRoles) }
          : {}),
        updatedById: actorUserId,
      },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'ROTA_POLICY_UPDATED',
      entityType: 'BranchRotaPolicy',
      entityId: saved.id,
      entityLabel: 'Branch Rota Policy',
      tenantId,
      userId: actorUserId,
      oldValue: existing
        ? (toJsonValue(existing) as Record<string, unknown>)
        : undefined,
      newValue: toJsonValue(saved) as Record<string, unknown>,
    });

    return this.getPolicyForBranch(tenantId, branchId);
  }

  async updateBranchCareSetting(
    tenantId: string,
    branchId: string,
    dto: BranchCareSettingDTO,
    actorUserId: string,
  ): Promise<ResolvedBranchRotaPolicy> {
    const existing = await verifyBranchInTenant(tenantId, branchId);
    const updated = await prisma.branch.update({
      where: { id: branchId, tenantId },
      data: {
        careSetting: dto.careSetting,
        ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
        ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
        ...(dto.geofenceRadiusMeters !== undefined
          ? { geofenceRadiusMeters: dto.geofenceRadiusMeters }
          : {}),
        updatedById: actorUserId,
      },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'ROTA_BRANCH_SETTING_UPDATED',
      entityType: 'Branch',
      entityId: branchId,
      entityLabel: updated.name,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return this.getPolicyForBranch(tenantId, branchId);
  }

  async updateWingCareSetting(
    tenantId: string,
    wingId: string,
    dto: WingCareSettingOverrideDTO,
    actorUserId: string,
  ) {
    const existing = await prisma.wing.findFirst({
      where: { id: wingId, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Wing / Property not found for this tenant');
    }

    const updated = await prisma.wing.update({
      where: { id: wingId, tenantId },
      data: {
        careSettingOverride: dto.careSettingOverride,
        ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
        ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
        ...(dto.geofenceRadiusMeters !== undefined
          ? { geofenceRadiusMeters: dto.geofenceRadiusMeters }
          : {}),
        updatedById: actorUserId,
      },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'ROTA_WING_SETTING_UPDATED',
      entityType: 'Wing',
      entityId: wingId,
      entityLabel: updated.name,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }
}
