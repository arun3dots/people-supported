import type {
  BranchCompliancePolicy,
  CareSetting,
  ComplianceRuleCode,
  EnforcementLevel,
  OperationalRoleDefinition,
  SettingTerminology,
  ShiftCategory,
  WingCareSetting,
} from "./types";
import { OPERATIONAL_ROLE_CATALOG } from "./role-catalog";

export { OPERATIONAL_ROLE_CATALOG } from "./role-catalog";

export const DEFAULT_RULE_ENFORCEMENT: Record<ComplianceRuleCode, EnforcementLevel> = {
  SHIFT_OVERLAP: "HardBlock",
  APPROVED_LEAVE_CLASH: "HardBlock",
  RTW_INVALID_OR_EXPIRED: "HardBlock",
  VISA_WEEKLY_HOUR_CAP: "HardBlock",
  NMC_PIN_MISSING_OR_EXPIRED: "HardBlock",
  RESIDENT_DO_NOT_ASSIGN: "HardBlock",
  WTR_DAILY_REST_11H: "OverrideWithReason",
  WTR_WEEKLY_REST_24H: "OverrideWithReason",
  WTR_MAX_48H_WEEKLY_AVG: "OverrideWithReason",
  DBS_MISSING_OR_EXPIRED: "OverrideWithReason",
  REQUIRED_CERTIFICATION_MISSING: "OverrideWithReason",
  SAFE_STAFFING_GAP_ON_PUBLISH: "OverrideWithReason",
  CONTRACTED_HOURS_EXCEEDED: "Advisory",
  RESIDENT_NON_PREFERRED_CARER: "Advisory",
  STAFF_SOFT_UNAVAILABLE: "Advisory",
  CREDENTIAL_EXPIRING_SOON: "Advisory",
  MANAGER_SELF_ASSIGNMENT: "Advisory",
};

export const DEFAULT_BRANCH_COMPLIANCE_POLICY: BranchCompliancePolicy = {
  ruleOverrides: {},
  allowManagerSelfAssign: true,
  requireRtwRecord: false,
  expiringSoonWarningDays: 30,
  earlyClockInMinutes: 15,
  lateClockInGraceMinutes: 30,
  defaultBreakMinutes: 30,
  breaksPaid: false,
};

export function mapCareHomeTypeToSetting(
  careHomeType?: string | null,
  fallback: CareSetting = "SupportedLiving",
): CareSetting {
  if (!careHomeType || !careHomeType.trim()) return fallback;
  const normalized = careHomeType.trim().toLowerCase();
  if (
    normalized.includes("dual") ||
    (normalized.includes("nursing") && normalized.includes("residential"))
  ) {
    return "DualRegistered";
  }
  if (normalized.includes("supported")) return "SupportedLiving";
  if (normalized.includes("nursing")) return "NursingCare";
  if (normalized.includes("residential") || normalized.includes("dementia")) {
    return "ResidentialCare";
  }
  return fallback;
}

export function resolveEffectiveWingSetting(
  branchCareSetting: CareSetting,
  wingOverride?: WingCareSetting | string | null,
): WingCareSetting {
  if (
    wingOverride === "SupportedLiving" ||
    wingOverride === "ResidentialCare" ||
    wingOverride === "NursingCare"
  ) {
    return wingOverride;
  }
  if (branchCareSetting === "DualRegistered") return "NursingCare";
  return branchCareSetting;
}

export function getSettingTerminology(setting: CareSetting): SettingTerminology {
  if (setting === "SupportedLiving") {
    return {
      locationSingular: "Property / House",
      locationPlural: "Properties / Houses",
      residentSingular: "Person Supported",
      residentPlural: "People Supported",
      leadRoleLabel: "Team Leader",
      coverageTabLabel: "Property Coverage",
    };
  }
  if (setting === "NursingCare" || setting === "DualRegistered") {
    return {
      locationSingular: "Unit / Wing",
      locationPlural: "Units / Wings",
      residentSingular: "Resident",
      residentPlural: "Residents",
      leadRoleLabel: "Nurse-in-Charge",
      coverageTabLabel: "Unit / Wing Coverage",
    };
  }
  return {
    locationSingular: "Unit / Wing",
    locationPlural: "Units / Wings",
    residentSingular: "Resident",
    residentPlural: "Residents",
    leadRoleLabel: "Shift Leader",
    coverageTabLabel: "Unit / Wing Coverage",
  };
}

export function getDefaultOperationalRolesForSetting(
  setting: CareSetting,
): OperationalRoleDefinition[] {
  if (setting === "DualRegistered") {
    return OPERATIONAL_ROLE_CATALOG.filter(
      (r) =>
        r.settings.includes("NursingCare") ||
        r.settings.includes("ResidentialCare"),
    );
  }
  return OPERATIONAL_ROLE_CATALOG.filter((r) => r.settings.includes(setting));
}

export function mapLegacyCareTypeToCategory(
  careType?: string | null,
  setting?: CareSetting,
): ShiftCategory {
  if (!careType || !careType.trim()) {
    if (setting === "NursingCare") return "NursingFloor";
    if (setting === "ResidentialCare") return "ResidentialFloor";
    return "SharedCore";
  }
  const lower = careType.trim().toLowerCase();
  if (lower.includes("off") || lower.includes("rest day")) return "OffRestDay";
  if (lower.includes("2:1")) return "TwoToOne";
  if (lower.includes("1:1")) return "OneToOne";
  if (lower.includes("sleep-in") || lower.includes("sleep in")) return "SleepIn";
  if (lower.includes("waking night")) return "WakingNight";
  if (lower.includes("nursing")) return "NursingFloor";
  if (lower.includes("residential")) return "ResidentialFloor";
  if (lower.includes("supernumerary")) return "Supernumerary";
  if (lower.includes("on-call") || lower.includes("on call")) return "OnCall";
  return "SharedCore";
}

export function isWorkingShift(
  shiftCategory?: string | null,
  careType?: string | null,
): boolean {
  if (shiftCategory === "OffRestDay") return false;
  if (!shiftCategory && careType) {
    const lower = careType.trim().toLowerCase();
    if (
      lower === "off" ||
      lower.includes("off / rest") ||
      lower.includes("rest day")
    ) {
      return false;
    }
  }
  return true;
}

export function isRnOperationalRole(role?: string | null): boolean {
  if (!role) return false;
  const norm = role.trim().toLowerCase().replace(/[^a-z]/g, "");
  return (
    norm === "registerednurse" ||
    norm === "nurseincharge" ||
    norm === "clinicallead" ||
    norm === "rn" ||
    norm === "nurse"
  );
}
