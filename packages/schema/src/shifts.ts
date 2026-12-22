import { z } from "zod";

export * from "./shift-details";

export const ShiftTypeSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().optional(),
  name: z.string().min(1),
  startTime: z.string().min(1),
  endTime: z.string().min(1),
  color: z.string().optional().nullable(),
});
export type ShiftTypeDTO = z.infer<typeof ShiftTypeSchema>;

export const CreateShiftTypeSchema = ShiftTypeSchema.omit({ id: true });
export type CreateShiftTypeDTO = z.infer<typeof CreateShiftTypeSchema>;

export const ShiftCareTypeEnum = z.enum([
  "Shared Care (Core Support)",
  "1:1 Dedicated Support",
  "2:1 Dedicated Support",
  "Sleep-in (Overnight)",
  "Waking Night",
  "Off / Rest Day",
]);
export type ShiftCareType = z.infer<typeof ShiftCareTypeEnum>;

export const ShiftCategoryEnum = z.enum([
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
]);
export type ShiftCategoryDTO = z.infer<typeof ShiftCategoryEnum>;

export const ShiftBandEnum = z.enum([
  "Early",
  "Late",
  "LongDay",
  "Twilight",
  "Night",
  "SleepIn",
]);
export type ShiftBandDTO = z.infer<typeof ShiftBandEnum>;

export const SlotStatusEnum = z.enum([
  "Open",
  "Offered",
  "Assigned",
  "AgencyBooked",
  "Cancelled",
]);
export type SlotStatusDTO = z.infer<typeof SlotStatusEnum>;

export const ShiftRoleSlotInputSchema = z.object({
  id: z.string().uuid().optional(),
  operationalRole: z.string().trim().min(1).max(80),
  slotIndex: z.number().int().min(1).optional(),
  slotStatus: SlotStatusEnum.optional(),
  isNurseInCharge: z.boolean().optional().default(false),
  isShiftLeader: z.boolean().optional().default(false),
  isSupernumerary: z.boolean().optional().default(false),
  requiresNmcPin: z.boolean().optional().default(false),
  requiresMedsCompetent: z.boolean().optional().default(false),
  assignedUserId: z.string().uuid().optional().nullable(),
  assignedResidentIds: z.array(z.string()).optional(),
  assignedRoomIds: z.array(z.string()).optional(),
  overrideReason: z.string().max(500).optional().nullable(),
});
export type ShiftRoleSlotInputDTO = z.infer<typeof ShiftRoleSlotInputSchema>;

export const ShiftSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().optional(),
  typeId: z.string().optional().nullable(),
  wingId: z.string().optional().nullable(),
  schemeId: z.string().optional().nullable(),
  unitId: z.string().optional().nullable(),
  roomId: z.string().optional().nullable(),
  rotaPeriodId: z.string().optional().nullable(),
  patternId: z.string().optional().nullable(),
  careType: z.string().optional().nullable(),
  shiftCategory: ShiftCategoryEnum.optional(),
  shiftBand: ShiftBandEnum.optional().nullable(),
  shiftWindow: z.string().optional().nullable(),
  durationHours: z.number().optional().nullable(),
  breakDurationMinutes: z.number().int().min(0).max(480).optional().nullable(),
  isBreakPaid: z.boolean().optional(),
  isSleepIn: z.boolean().optional(),
  requiredHeadcount: z.number().int().min(1).max(50).optional().nullable(),
  assignmentType: z.enum(["Property", "Person", "Scheme"]).optional().nullable(),
  startTime: z.union([z.string(), z.date()]),
  endTime: z.union([z.string(), z.date()]),
  status: z.enum(["Draft", "Published", "Cancelled"]).default("Draft"),
  cancellationReason: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  userIds: z.array(z.string()).optional(),
  residentIds: z.array(z.string()).optional(),
  targetResidentIds: z.array(z.string()).optional(),
  slots: z.array(ShiftRoleSlotInputSchema).optional(),
  overrideReason: z.string().max(500).optional().nullable(),
  residentAssignmentConfirmed: z.boolean().optional(),
  repeatUntil: z.union([z.string(), z.date()]).optional(),
  repeatDays: z.array(z.number().int().min(0).max(6)).optional(),
});
export type ShiftDTO = z.infer<typeof ShiftSchema>;

export const CreateShiftSchema = ShiftSchema.omit({ id: true });
export type CreateShiftDTO = z.infer<typeof CreateShiftSchema>;

export const UpdateShiftSchema = ShiftSchema.omit({ id: true }).partial();
export type UpdateShiftDTO = z.infer<typeof UpdateShiftSchema>;

// Allows userIds: [] (or omitted) when creating Open shifts or typed slots.
export const CreateShiftScheduleSchema = CreateShiftSchema.extend({
  status: z.enum(["Draft", "Published", "Cancelled"]),
  userIds: z.array(z.string()).default([]),
});
export type CreateShiftScheduleDTO = z.infer<typeof CreateShiftScheduleSchema>;

export const UpdateShiftScheduleSchema = CreateShiftScheduleSchema.partial();
export type UpdateShiftScheduleDTO = z.infer<typeof UpdateShiftScheduleSchema>;

export const ReassignStaffWorkSchema = z.object({
  staffId: z.string().min(1, "Staff ID is required"),
  schemeId: z.string().min(1, "Scheme is required"),
  propertyId: z.string().min(1, "Property is required"),
  assignmentType: z.enum(["Primary", "Secondary"]).default("Primary"),
  effectiveFrom: z.string().min(1, "Effective date is required"),
  endDate: z.string().optional().nullable(),
  reason: z.string().min(1, "Reason for reassignment is required"),
  notes: z.string().optional().nullable(),
});
export type ReassignStaffWorkDTO = z.infer<typeof ReassignStaffWorkSchema>;

export const ShiftAssignmentSchema = z.object({
  id: z.string().uuid().optional(),
  shiftId: z.string().uuid(),
  userId: z.string().uuid(),
  role: z.string().min(1),
  operationalRole: z.string().optional().nullable(),
  slotId: z.string().uuid().optional().nullable(),
  overrideReason: z.string().max(500).optional().nullable(),
});
export type ShiftAssignmentDTO = z.infer<typeof ShiftAssignmentSchema>;

export const CreateShiftAssignmentSchema = ShiftAssignmentSchema.omit({
  id: true,
});
export type CreateShiftAssignmentDTO = z.infer<
  typeof CreateShiftAssignmentSchema
>;

export const ShiftRequestSchema = z.object({
  id: z.string().uuid().optional(),
  type: z.enum(["Leave", "Change", "Cover"]),
  status: z.enum(["Pending", "Approved", "Rejected"]).default("Pending"),
  startTime: z
    .union([z.string(), z.date()])
    .refine(
      (val) => {
        if (!val || val === "") return false;
        return !Number.isNaN(new Date(val).getTime());
      },
      { message: "A valid start date and time is required" },
    ),
  endTime: z
    .union([z.string(), z.date()])
    .optional()
    .nullable()
    .refine(
      (val) => {
        if (!val || val === "") return true;
        return !Number.isNaN(new Date(val).getTime());
      },
      { message: "Invalid end date and time" },
    ),
  reason: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  shiftId: z.string().uuid().optional().nullable(),
});
export type ShiftRequestDTO = z.infer<typeof ShiftRequestSchema>;

export const CreateShiftRequestSchema = ShiftRequestSchema.omit({
  id: true,
  status: true,
});
export type CreateShiftRequestDTO = z.infer<typeof CreateShiftRequestSchema>;

export const UpdateShiftRequestStatusSchema = z.object({
  status: z.enum(["Pending", "Approved", "Rejected"]),
  adminNotes: z.string().optional().nullable(),
});
export type UpdateShiftRequestStatusDTO = z.infer<
  typeof UpdateShiftRequestStatusSchema
>;

export const StartShiftLogSchema = z.object({
  shiftId: z.string().uuid(),
  slotId: z.string().uuid().optional().nullable(),
  notes: z.string().optional().nullable(),
  clockInLat: z.number().min(-90).max(90).optional().nullable(),
  clockInLng: z.number().min(-180).max(180).optional().nullable(),
  clockInAccuracyMeters: z.number().min(0).optional().nullable(),
});
export type StartShiftLogDTO = z.infer<typeof StartShiftLogSchema>;

export const EndShiftLogSchema = z.object({
  handoverNotes: z.string().optional().nullable(),
  tasksCompleted: z.number().int().optional(),
  tasksTotal: z.number().int().optional(),
  clockOutLat: z.number().min(-90).max(90).optional().nullable(),
  clockOutLng: z.number().min(-180).max(180).optional().nullable(),
  disturbedSleepMinutes: z.number().int().min(0).max(1440).optional(),
  disturbedSleepNotes: z.string().max(1000).optional().nullable(),
});
export type EndShiftLogDTO = z.infer<typeof EndShiftLogSchema>;

export const StartShiftSchema = z.object({
  notes: z.string().optional(),
  slotId: z.string().uuid().optional().nullable(),
  clockInLat: z.number().min(-90).max(90).optional().nullable(),
  clockInLng: z.number().min(-180).max(180).optional().nullable(),
  clockInAccuracyMeters: z.number().min(0).optional().nullable(),
});
export type StartShiftDTO = z.infer<typeof StartShiftSchema>;

export const EndShiftSchema = z.object({
  handoverNotes: z.string().optional(),
  handoverType: z
    .enum(["General", "ClinicalRN", "ShiftLeader", "Property"])
    .optional(),
  tasksCompleted: z.number().int().nonnegative().optional(),
  tasksTotal: z.number().int().nonnegative().optional(),
  clockOutLat: z.number().min(-90).max(90).optional().nullable(),
  clockOutLng: z.number().min(-180).max(180).optional().nullable(),
  disturbedSleepMinutes: z.number().int().min(0).max(1440).optional(),
  disturbedSleepNotes: z.string().max(1000).optional().nullable(),
});
export type EndShiftDTO = z.infer<typeof EndShiftSchema>;

export const UpdateHandoverNotesSchema = z.object({
  handoverNotes: z.string().min(1, "Handover notes are required"),
});
export type UpdateHandoverNotesDTO = z.infer<typeof UpdateHandoverNotesSchema>;
