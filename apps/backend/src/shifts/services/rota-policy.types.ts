import type { CustomOperationalRoleDTO } from '@repo/schema';
import {
  type CareSetting,
  type ComplianceRuleCode,
  DEFAULT_RULE_ENFORCEMENT,
  type EnforcementLevel,
  getDefaultOperationalRolesForSetting,
  getSettingTerminology,
  mapCareHomeTypeToSetting,
} from '@repo/rota-engine';

export interface ResolvedBranchRotaPolicy {
  branchId: string;
  branchName: string;
  careSetting: CareSetting;
  terminology: ReturnType<typeof getSettingTerminology>;
  defaultOperationalRoles: ReturnType<
    typeof getDefaultOperationalRolesForSetting
  >;
  customOperationalRoles: CustomOperationalRoleDTO[];
  defaultRuleEnforcement: typeof DEFAULT_RULE_ENFORCEMENT;
  policy: {
    id: string | null;
    earlyClockInMinutes: number;
    lateClockInGraceMinutes: number;
    requireGeofence: boolean;
    allowManagerSelfAssign: boolean;
    defaultBreakMinutes: number;
    breaksPaid: boolean;
    ruleOverrides: Partial<Record<ComplianceRuleCode, EnforcementLevel>>;
  };
  geofence: {
    latitude: number | null;
    longitude: number | null;
    geofenceRadiusMeters: number | null;
  };
  wings: Array<{
    id: string;
    name: string;
    careSettingOverride: string | null;
    effectiveCareSetting: string;
    latitude: number | null;
    longitude: number | null;
    geofenceRadiusMeters: number | null;
  }>;
}

export function parseRuleOverrides(
  raw: unknown,
): Partial<Record<ComplianceRuleCode, EnforcementLevel>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as Partial<Record<ComplianceRuleCode, EnforcementLevel>>;
}

export function parseCustomRoles(raw: unknown): CustomOperationalRoleDTO[] {
  if (!Array.isArray(raw)) return [];
  return raw as CustomOperationalRoleDTO[];
}

export function normalizeCareSetting(
  branchCareSetting: string | null | undefined,
  tenantCareHomeType: string | null | undefined,
): CareSetting {
  if (
    branchCareSetting === 'SupportedLiving' ||
    branchCareSetting === 'ResidentialCare' ||
    branchCareSetting === 'NursingCare' ||
    branchCareSetting === 'DualRegistered'
  ) {
    return branchCareSetting;
  }
  return mapCareHomeTypeToSetting(tenantCareHomeType, 'SupportedLiving');
}
