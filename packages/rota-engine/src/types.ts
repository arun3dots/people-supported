export const CARE_SETTINGS = [
  "SupportedLiving",
  "ResidentialCare",
  "NursingCare",
  "DualRegistered",
] as const;
export type CareSetting = (typeof CARE_SETTINGS)[number];

export const WING_CARE_SETTINGS = [
  "SupportedLiving",
  "ResidentialCare",
  "NursingCare",
] as const;
export type WingCareSetting = (typeof WING_CARE_SETTINGS)[number];

export const STANDARD_OPERATIONAL_ROLES = [
  "SupportWorker",
  "SeniorSupportWorker",
  "TeamLeader",
  "SleepInWorker",
  "WakingNightWorker",
  "CareAssistant",
  "SeniorCarer",
  "ShiftLeader",
  "MedsLead",
  "NightCarer",
  "ActivitiesCoordinator",
  "RegisteredNurse",
  "NurseInCharge",
  "ClinicalLead",
  "HealthcareAssistant",
  "SeniorHCA",
  "RegisteredManager",
  "DeputyManager",
  "BankWorker",
  "AgencyWorker",
] as const;
export type StandardOperationalRole =
  (typeof STANDARD_OPERATIONAL_ROLES)[number];
export type OperationalRole = StandardOperationalRole | (string & {});

export const SHIFT_CATEGORIES = [
  "SharedCore",
  "OneToOne",
  "TwoToOne",
  "SleepIn",
  "WakingNight",
  "NursingFloor",
  "ResidentialFloor",
  "Supernumerary",
  "OnCall",
  "OffRestDay",
] as const;
export type ShiftCategory = (typeof SHIFT_CATEGORIES)[number];

export const SHIFT_BANDS = [
  "Early",
  "Late",
  "LongDay",
  "Twilight",
  "Night",
  "SleepIn",
] as const;
export type ShiftBand = (typeof SHIFT_BANDS)[number];

export const SLOT_STATUSES = [
  "Open",
  "Offered",
  "Assigned",
  "AgencyBooked",
  "Cancelled",
] as const;
export type SlotStatus = (typeof SLOT_STATUSES)[number];

export const ROTA_PERIOD_STATUSES = ["Draft", "Published", "Locked"] as const;
export type RotaPeriodStatus = (typeof ROTA_PERIOD_STATUSES)[number];

export const ENFORCEMENT_LEVELS = [
  "HardBlock",
  "OverrideWithReason",
  "Advisory",
  "Disabled",
] as const;
export type EnforcementLevel = (typeof ENFORCEMENT_LEVELS)[number];

export const COMPLIANCE_RULE_CODES = [
  "SHIFT_OVERLAP",
  "APPROVED_LEAVE_CLASH",
  "RTW_INVALID_OR_EXPIRED",
  "VISA_WEEKLY_HOUR_CAP",
  "NMC_PIN_MISSING_OR_EXPIRED",
  "RESIDENT_DO_NOT_ASSIGN",
  "WTR_DAILY_REST_11H",
  "WTR_WEEKLY_REST_24H",
  "WTR_MAX_48H_WEEKLY_AVG",
  "DBS_MISSING_OR_EXPIRED",
  "REQUIRED_CERTIFICATION_MISSING",
  "SAFE_STAFFING_GAP_ON_PUBLISH",
  "CONTRACTED_HOURS_EXCEEDED",
  "RESIDENT_NON_PREFERRED_CARER",
  "STAFF_SOFT_UNAVAILABLE",
  "CREDENTIAL_EXPIRING_SOON",
  "MANAGER_SELF_ASSIGNMENT",
] as const;
export type ComplianceRuleCode = (typeof COMPLIANCE_RULE_CODES)[number];

export interface SettingTerminology {
  locationSingular: string;
  locationPlural: string;
  residentSingular: string;
  residentPlural: string;
  leadRoleLabel: string;
  coverageTabLabel: string;
}

export interface OperationalRoleDefinition {
  code: StandardOperationalRole;
  label: string;
  defaultRequiresNmcPin: boolean;
  defaultRequiresMedsCompetent: boolean;
  defaultIsNurseInCharge: boolean;
  defaultIsShiftLeader: boolean;
  settings: readonly WingCareSetting[];
}

export interface BranchCompliancePolicy {
  ruleOverrides?: Partial<Record<ComplianceRuleCode, EnforcementLevel>>;
  allowManagerSelfAssign: boolean;
  requireRtwRecord?: boolean;
  expiringSoonWarningDays?: number;
  earlyClockInMinutes?: number;
  lateClockInGraceMinutes?: number;
  defaultBreakMinutes?: number;
  breaksPaid?: boolean;
}

export interface ComplianceFinding {
  code: ComplianceRuleCode;
  level: Exclude<EnforcementLevel, "Disabled">;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface ComplianceEvaluationResult {
  allowed: boolean;
  requiresOverrideReason: boolean;
  hardBlocks: ComplianceFinding[];
  overridesRequired: ComplianceFinding[];
  advisories: ComplianceFinding[];
  findings: ComplianceFinding[];
}

export interface StaffRtwInput {
  rtwStatus: string;
  expiryDate?: Date | null;
  maxHoursPerWeek?: number | null;
}

export interface StaffDbsInput {
  status: string;
  expiryDate?: Date | null;
}

export interface StaffCertificationInput {
  name: string;
  skills?: readonly string[];
  status: string;
  expiryDate: Date;
}

export interface StaffTrainingInput {
  type: string;
  expiryDate: Date;
}

export interface StaffLeaveInput {
  id: string;
  status: string;
  startDate: Date;
  endDate: Date;
  isPartialDay?: boolean;
  startTime?: Date | null;
  endTime?: Date | null;
}

export interface StaffAvailabilityInput {
  kind: "RecurringWeekly" | "DateOverride";
  dayOfWeek?: number | null;
  specificDate?: Date | string | null;
  startTime?: string | null;
  endTime?: string | null;
  preference: "Available" | "Preferred" | "Unavailable";
}

export interface ExistingShiftWindowInput {
  shiftId: string;
  startTime: Date;
  endTime: Date;
  shiftCategory?: ShiftCategory | string | null;
  careType?: string | null;
  status?: string | null;
  breakDurationMinutes?: number | null;
  isBreakPaid?: boolean | null;
  isSleepIn?: boolean | null;
}

export interface CandidateResidentConstraintInput {
  id: string;
  fullName: string;
  doNotAssignIds: readonly string[];
  preferredCarerIds: readonly string[];
  requiredCertifications: readonly string[];
}

export interface CandidateStaffInput {
  userId: string;
  fullName: string;
  nmcPin?: string | null;
  nmcPinExpiry?: Date | null;
  wtrOptOut?: boolean;
  contractedHoursPerWeek?: number | null;
  rightToWork?: StaffRtwInput | null;
  dbsCheck?: StaffDbsInput | null;
  certifications?: readonly StaffCertificationInput[];
  trainings?: readonly StaffTrainingInput[];
  leaves?: readonly StaffLeaveInput[];
  availabilities?: readonly StaffAvailabilityInput[];
  existingShifts?: readonly ExistingShiftWindowInput[];
}

export interface CandidateSlotInput {
  shiftId?: string;
  startTime: Date;
  endTime: Date;
  shiftCategory?: ShiftCategory | string | null;
  careType?: string | null;
  operationalRole?: OperationalRole | null;
  requiresNmcPin?: boolean;
  requiresMedsCompetent?: boolean;
  breakDurationMinutes?: number;
  isBreakPaid?: boolean;
  isSleepIn?: boolean;
  residents?: readonly CandidateResidentConstraintInput[];
}
