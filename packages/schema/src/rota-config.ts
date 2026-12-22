import { z } from "zod";
import { careSettingEnum, wingCareSettingEnum } from "./facility";
import { ShiftBandEnum, ShiftCategoryEnum } from "./shifts";

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const EnforcementLevelEnum = z.enum([
  "HardBlock",
  "OverrideWithReason",
  "Advisory",
  "Disabled",
]);
export type EnforcementLevelDTO = z.infer<typeof EnforcementLevelEnum>;

export const ComplianceRuleCodeEnum = z.enum([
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
]);
export type ComplianceRuleCodeDTO = z.infer<typeof ComplianceRuleCodeEnum>;

export const BranchCareSettingSchema = z.object({
  branchId: z.string().uuid().optional(),
  careSetting: careSettingEnum,
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  geofenceRadiusMeters: z.number().int().min(10).max(10000).optional().nullable(),
});
export type BranchCareSettingDTO = z.infer<typeof BranchCareSettingSchema>;

export const WingCareSettingOverrideSchema = z.object({
  careSettingOverride: wingCareSettingEnum.nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  geofenceRadiusMeters: z.number().int().min(10).max(10000).optional().nullable(),
});
export type WingCareSettingOverrideDTO = z.infer<
  typeof WingCareSettingOverrideSchema
>;

export const CustomOperationalRoleSchema = z.object({
  code: z.string().trim().min(2).max(60),
  label: z.string().trim().min(2).max(100),
  defaultRequiresNmcPin: z.boolean().default(false),
  defaultRequiresMedsCompetent: z.boolean().default(false),
  defaultIsNurseInCharge: z.boolean().default(false),
  defaultIsShiftLeader: z.boolean().default(false),
});
export type CustomOperationalRoleDTO = z.infer<
  typeof CustomOperationalRoleSchema
>;

export const BranchRotaPolicySchema = z.object({
  branchId: z.string().uuid().optional(),
  earlyClockInMinutes: z.number().int().min(0).max(180).default(15),
  lateClockInGraceMinutes: z.number().int().min(0).max(240).default(30),
  requireGeofence: z.boolean().default(false),
  allowManagerSelfAssign: z.boolean().default(true),
  defaultBreakMinutes: z.number().int().min(0).max(240).default(30),
  breaksPaid: z.boolean().default(false),
  ruleOverrides: z
    .record(ComplianceRuleCodeEnum, EnforcementLevelEnum)
    .optional()
    .nullable(),
  customOperationalRoles: z
    .array(CustomOperationalRoleSchema)
    .optional()
    .nullable(),
});
export type BranchRotaPolicyDTO = z.infer<typeof BranchRotaPolicySchema>;

export const UpdateBranchRotaPolicySchema = BranchRotaPolicySchema.partial();
export type UpdateBranchRotaPolicyDTO = z.infer<
  typeof UpdateBranchRotaPolicySchema
>;

export const RoleRequirementSchema = z.object({
  operationalRole: z.string().trim().min(1).max(80),
  minCount: z.number().int().min(1).max(50),
  requiresNmcPin: z.boolean().optional(),
  requiresMedsCompetent: z.boolean().optional(),
  isNurseInCharge: z.boolean().optional(),
  isShiftLeader: z.boolean().optional(),
});
export type RoleRequirementDTO = z.infer<typeof RoleRequirementSchema>;

export const SafeStaffingRuleSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  schemeId: z.string().uuid().optional().nullable(),
  wingId: z.string().uuid().optional().nullable(),
  residentId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2).max(120),
  dayOfWeek: z.number().int().min(0).max(6).optional().nullable(),
  shiftBand: ShiftBandEnum,
  startTime: z.string().regex(HHMM_REGEX, "Use HH:mm format"),
  endTime: z.string().regex(HHMM_REGEX, "Use HH:mm format"),
  shiftCategory: ShiftCategoryEnum,
  minStaffCount: z.number().int().min(1).max(100),
  roleRequirements: z.array(RoleRequirementSchema).default([]),
  weeklyCommissionedHours: z.number().min(0).max(1000).optional().nullable(),
  isActive: z.boolean().default(true),
});
export type SafeStaffingRuleDTO = z.infer<typeof SafeStaffingRuleSchema>;

export const CreateSafeStaffingRuleSchema = SafeStaffingRuleSchema.omit({
  id: true,
});
export type CreateSafeStaffingRuleDTO = z.infer<
  typeof CreateSafeStaffingRuleSchema
>;

export const UpdateSafeStaffingRuleSchema =
  CreateSafeStaffingRuleSchema.partial();
export type UpdateSafeStaffingRuleDTO = z.infer<
  typeof UpdateSafeStaffingRuleSchema
>;

const queryBooleanSchema = z.preprocess((val) => {
  if (typeof val === "string") {
    const lower = val.trim().toLowerCase();
    if (lower === "false" || lower === "0" || lower === "no") return false;
    if (lower === "true" || lower === "1" || lower === "yes") return true;
  }
  return val;
}, z.boolean());

export const SafeStaffingGapQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  from: z.string().regex(DATE_KEY_REGEX, "Use YYYY-MM-DD"),
  to: z.string().regex(DATE_KEY_REGEX, "Use YYYY-MM-DD"),
  includeDrafts: queryBooleanSchema.optional().default(true),
});
export type SafeStaffingGapQueryDTO = z.infer<
  typeof SafeStaffingGapQuerySchema
>;

export const RotaPeriodStatusEnum = z.enum(["Draft", "Published", "Locked"]);
export type RotaPeriodStatusDTO = z.infer<typeof RotaPeriodStatusEnum>;

export const RotaPeriodSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  weekStartDate: z.string().regex(DATE_KEY_REGEX, "Use Monday YYYY-MM-DD"),
  status: RotaPeriodStatusEnum.default("Draft"),
  unlockReason: z.string().max(500).optional().nullable(),
});
export type RotaPeriodDTO = z.infer<typeof RotaPeriodSchema>;

export const PublishRotaPeriodSchema = z.object({
  branchId: z.string().uuid().optional(),
  weekStartDate: z.string().regex(DATE_KEY_REGEX, "Use Monday YYYY-MM-DD"),
  overrideSafeStaffingReason: z.string().trim().min(3).max(500).optional(),
});
export type PublishRotaPeriodDTO = z.infer<typeof PublishRotaPeriodSchema>;

export const LockRotaPeriodSchema = z.object({
  branchId: z.string().uuid().optional(),
  weekStartDate: z.string().regex(DATE_KEY_REGEX, "Use Monday YYYY-MM-DD"),
});
export type LockRotaPeriodDTO = z.infer<typeof LockRotaPeriodSchema>;

export const UnlockRotaPeriodSchema = z.object({
  branchId: z.string().uuid().optional(),
  weekStartDate: z.string().regex(DATE_KEY_REGEX, "Use Monday YYYY-MM-DD"),
  unlockReason: z.string().trim().min(3, "Unlock reason is required").max(500),
});
export type UnlockRotaPeriodDTO = z.infer<typeof UnlockRotaPeriodSchema>;

export const RotaPatternSlotSchema = z.object({
  id: z.string().uuid().optional(),
  weekIndex: z.number().int().min(0).max(3).default(0),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(HHMM_REGEX, "Use HH:mm format"),
  endTime: z.string().regex(HHMM_REGEX, "Use HH:mm format"),
  shiftTypeId: z.string().uuid().optional().nullable(),
  shiftCategory: ShiftCategoryEnum.default("SharedCore"),
  wingId: z.string().uuid().optional().nullable(),
  schemeId: z.string().uuid().optional().nullable(),
  residentIds: z.array(z.string().uuid()).default([]),
  operationalRole: z.string().trim().min(1).max(80),
  requiredCount: z.number().int().min(1).max(30).default(1),
  defaultUserId: z.string().uuid().optional().nullable(),
  isNurseInCharge: z.boolean().default(false),
  isShiftLeader: z.boolean().default(false),
  requiresNmcPin: z.boolean().default(false),
  requiresMedsCompetent: z.boolean().default(false),
  breakMinutes: z.number().int().min(0).max(240).default(0),
  isBreakPaid: z.boolean().default(false),
});
export type RotaPatternSlotDTO = z.infer<typeof RotaPatternSlotSchema>;

export const RotaPatternSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  cycleWeeks: z.number().int().min(1).max(4).default(1),
  wingId: z.string().uuid().optional().nullable(),
  schemeId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().default(true),
  slots: z.array(RotaPatternSlotSchema).default([]),
});
export type RotaPatternDTO = z.infer<typeof RotaPatternSchema>;

export const CreateRotaPatternSchema = RotaPatternSchema.omit({ id: true });
export type CreateRotaPatternDTO = z.infer<typeof CreateRotaPatternSchema>;

export const UpdateRotaPatternSchema = CreateRotaPatternSchema.partial();
export type UpdateRotaPatternDTO = z.infer<typeof UpdateRotaPatternSchema>;

export const PreviewApplyRotaPatternSchema = z.object({
  fromDate: z.string().regex(DATE_KEY_REGEX, "Use YYYY-MM-DD"),
  toDate: z.string().regex(DATE_KEY_REGEX, "Use YYYY-MM-DD"),
  anchorWeekStartDate: z.string().regex(DATE_KEY_REGEX).optional(),
  skipDuplicates: z.boolean().default(true),
  publishImmediately: z.boolean().default(false),
  overrideReason: z.string().max(500).optional(),
});
export type PreviewApplyRotaPatternDTO = z.infer<
  typeof PreviewApplyRotaPatternSchema
>;

export const AssignShiftSlotSchema = z.object({
  userId: z.string().uuid(),
  overrideReason: z.string().trim().min(3).max(500).optional(),
  assignedResidentIds: z.array(z.string().uuid()).optional(),
  assignedRoomIds: z.array(z.string().uuid()).optional(),
});
export type AssignShiftSlotDTO = z.infer<typeof AssignShiftSlotSchema>;

export const CompliancePrecheckSchema = z.object({
  branchId: z.string().uuid().optional(),
  userId: z.string().uuid(),
  shiftId: z.string().uuid().optional(),
  startTime: z.union([z.string(), z.date()]),
  endTime: z.union([z.string(), z.date()]),
  shiftCategory: ShiftCategoryEnum.optional(),
  operationalRole: z.string().optional().nullable(),
  requiresNmcPin: z.boolean().optional(),
  requiresMedsCompetent: z.boolean().optional(),
  breakDurationMinutes: z.number().int().min(0).optional(),
  isBreakPaid: z.boolean().optional(),
  isSleepIn: z.boolean().optional(),
  residentIds: z.array(z.string().uuid()).optional(),
});
export type CompliancePrecheckDTO = z.infer<typeof CompliancePrecheckSchema>;
