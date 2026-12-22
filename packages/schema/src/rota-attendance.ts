import { z } from "zod";

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const AttendanceStatusEnum = z.enum([
  "Pending",
  "Approved",
  "Disputed",
  "Locked",
]);
export type AttendanceStatusDTO = z.infer<typeof AttendanceStatusEnum>;

export const AttendanceAdjustmentSchema = z.object({
  adjustedStartTime: z.union([z.string(), z.date()]).optional().nullable(),
  adjustedEndTime: z.union([z.string(), z.date()]).optional().nullable(),
  adjustedBreakMinutes: z.number().int().min(0).max(480).optional().nullable(),
  disturbedSleepMinutes: z.number().int().min(0).max(1440).optional(),
  disturbedSleepNotes: z.string().max(1000).optional().nullable(),
  attendanceStatus: AttendanceStatusEnum.optional(),
  adjustmentReason: z
    .string()
    .trim()
    .min(3, "Adjustment reason is required")
    .max(500),
});
export type AttendanceAdjustmentDTO = z.infer<
  typeof AttendanceAdjustmentSchema
>;

export const HandoverTypeEnum = z.enum([
  "General",
  "ClinicalRN",
  "ShiftLeader",
  "Property",
]);
export type HandoverTypeDTO = z.infer<typeof HandoverTypeEnum>;

export const ShiftHandoverCreateSchema = z.object({
  staffShiftLogId: z.string().uuid().optional().nullable(),
  wingId: z.string().uuid().optional().nullable(),
  handoverType: HandoverTypeEnum.default("General"),
  comment: z.string().trim().min(1, "Handover comment is required").max(4000),
  missedTasks: z.number().int().nonnegative().default(0),
  incidentCount: z.number().int().nonnegative().default(0),
  clinicalFlags: z.record(z.string(), z.unknown()).optional().nullable(),
});
export type ShiftHandoverCreateDTO = z.infer<typeof ShiftHandoverCreateSchema>;

export const ShiftHandoverResponseSchema = z.object({
  id: z.string().uuid(),
  shiftId: z.string().uuid(),
  staffShiftLogId: z.string().uuid().nullable(),
  wingId: z.string().uuid().nullable(),
  authorUserId: z.string().uuid(),
  authorName: z.string().optional(),
  handoverType: HandoverTypeEnum,
  comment: z.string(),
  missedTasks: z.number().int(),
  incidentCount: z.number().int(),
  clinicalFlags: z.record(z.string(), z.unknown()).nullable().optional(),
  lockedAt: z.union([z.string(), z.date()]),
  createdAt: z.union([z.string(), z.date()]),
});
export type ShiftHandoverResponseDTO = z.infer<
  typeof ShiftHandoverResponseSchema
>;

export const CommissionedHoursBudgetSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  schemeId: z.string().uuid().optional().nullable(),
  residentId: z.string().uuid().optional().nullable(),
  commissioningLa: z.string().max(150).optional().nullable(),
  poReference: z.string().max(100).optional().nullable(),
  effectiveFrom: z.union([z.string().min(1), z.date()]),
  effectiveTo: z.union([z.string(), z.date()]).optional().nullable(),
  sharedCoreHoursPerWeek: z.coerce.number().min(0).max(2000).default(0),
  oneToOneHoursPerWeek: z.coerce.number().min(0).max(500).default(0),
  twoToOneHoursPerWeek: z.coerce.number().min(0).max(500).default(0),
  sleepInNightsPerWeek: z.coerce.number().min(0).max(21).default(0),
  wakingNightHoursPerWeek: z.coerce.number().min(0).max(500).default(0),
  notes: z.string().max(1000).optional().nullable(),
});
export type CommissionedHoursBudgetDTO = z.infer<
  typeof CommissionedHoursBudgetSchema
>;

export const CreateCommissionedHoursBudgetSchema =
  CommissionedHoursBudgetSchema.omit({ id: true });
export type CreateCommissionedHoursBudgetDTO = z.infer<
  typeof CreateCommissionedHoursBudgetSchema
>;

export const UpdateCommissionedHoursBudgetSchema =
  CreateCommissionedHoursBudgetSchema.partial();
export type UpdateCommissionedHoursBudgetDTO = z.infer<
  typeof UpdateCommissionedHoursBudgetSchema
>;

export const SlReconciliationQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  from: z.string().regex(DATE_KEY_REGEX, "Use YYYY-MM-DD"),
  to: z.string().regex(DATE_KEY_REGEX, "Use YYYY-MM-DD"),
  schemeId: z.string().uuid().optional(),
  residentId: z.string().uuid().optional(),
  format: z.enum(["json", "csv"]).optional().default("json"),
});
export type SlReconciliationQueryDTO = z.infer<
  typeof SlReconciliationQuerySchema
>;
