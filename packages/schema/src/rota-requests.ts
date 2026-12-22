import { z } from "zod";
import { LeaveStatusEnum, LeaveTypeEnum } from "./leave-requests";

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const UnifiedLeaveRequestSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional().nullable(),
  staffId: z.string().uuid().optional(),
  type: LeaveTypeEnum,
  startDate: z.union([z.string().min(1), z.date()]),
  endDate: z.union([z.string().min(1), z.date()]),
  isPartialDay: z.boolean().optional(),
  startTime: z.union([z.string(), z.date()]).optional().nullable(),
  endTime: z.union([z.string(), z.date()]).optional().nullable(),
  reason: z.string().max(1000).optional().nullable(),
  status: LeaveStatusEnum.default("Pending"),
  adminNotes: z.string().max(1000).optional().nullable(),
});
export type UnifiedLeaveRequestDTO = z.infer<typeof UnifiedLeaveRequestSchema>;

export const CreateUnifiedLeaveRequestSchema = UnifiedLeaveRequestSchema.omit({
  id: true,
  status: true,
  adminNotes: true,
});
export type CreateUnifiedLeaveRequestDTO = z.infer<
  typeof CreateUnifiedLeaveRequestSchema
>;

export const UpdateUnifiedLeaveStatusSchema = z.object({
  status: z.enum(["Approved", "Declined", "Cancelled"]),
  adminNotes: z.string().max(1000).optional().nullable(),
});
export type UpdateUnifiedLeaveStatusDTO = z.infer<
  typeof UpdateUnifiedLeaveStatusSchema
>;

export const StaffAvailabilityKindEnum = z.enum([
  "RecurringWeekly",
  "DateOverride",
]);
export type StaffAvailabilityKindDTO = z.infer<
  typeof StaffAvailabilityKindEnum
>;

export const StaffAvailabilityPreferenceEnum = z.enum([
  "Available",
  "Preferred",
  "Unavailable",
]);
export type StaffAvailabilityPreferenceDTO = z.infer<
  typeof StaffAvailabilityPreferenceEnum
>;

export const StaffAvailabilitySchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  kind: StaffAvailabilityKindEnum,
  dayOfWeek: z.number().int().min(0).max(6).optional().nullable(),
  specificDate: z.union([z.string(), z.date()]).optional().nullable(),
  startTime: z.string().regex(HHMM_REGEX, "Use HH:mm format").optional().nullable(),
  endTime: z.string().regex(HHMM_REGEX, "Use HH:mm format").optional().nullable(),
  preference: StaffAvailabilityPreferenceEnum,
  notes: z.string().max(500).optional().nullable(),
});
export type StaffAvailabilityDTO = z.infer<typeof StaffAvailabilitySchema>;

export const CreateStaffAvailabilitySchema = StaffAvailabilitySchema.omit({
  id: true,
});
export type CreateStaffAvailabilityDTO = z.infer<
  typeof CreateStaffAvailabilitySchema
>;

export const UpdateStaffAvailabilitySchema =
  CreateStaffAvailabilitySchema.partial();
export type UpdateStaffAvailabilityDTO = z.infer<
  typeof UpdateStaffAvailabilitySchema
>;

export const BulkUpsertStaffAvailabilitySchema = z.object({
  branchId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  entries: z.array(CreateStaffAvailabilitySchema).max(60),
});
export type BulkUpsertStaffAvailabilityDTO = z.infer<
  typeof BulkUpsertStaffAvailabilitySchema
>;

export const ShiftSwapTypeEnum = z.enum(["Swap", "Cover"]);
export type ShiftSwapTypeDTO = z.infer<typeof ShiftSwapTypeEnum>;

export const ShiftSwapStatusEnum = z.enum([
  "PendingPeer",
  "PendingManager",
  "Approved",
  "Rejected",
  "Cancelled",
]);
export type ShiftSwapStatusDTO = z.infer<typeof ShiftSwapStatusEnum>;

export const ShiftSwapRequestSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  requesterSlotId: z.string().uuid(),
  targetUserId: z.string().uuid().optional().nullable(),
  targetSlotId: z.string().uuid().optional().nullable(),
  requestType: ShiftSwapTypeEnum,
  reason: z.string().max(500).optional().nullable(),
});
export type ShiftSwapRequestDTO = z.infer<typeof ShiftSwapRequestSchema>;

export const CreateShiftSwapRequestSchema = ShiftSwapRequestSchema.omit({
  id: true,
});
export type CreateShiftSwapRequestDTO = z.infer<
  typeof CreateShiftSwapRequestSchema
>;

export const RespondShiftSwapPeerSchema = z.object({
  accept: z.boolean(),
  note: z.string().max(500).optional().nullable(),
});
export type RespondShiftSwapPeerDTO = z.infer<
  typeof RespondShiftSwapPeerSchema
>;

export const ReviewShiftSwapManagerSchema = z.object({
  decision: z.enum(["Approved", "Rejected"]),
  managerNote: z.string().max(500).optional().nullable(),
  overrideReason: z.string().trim().min(3).max(500).optional(),
});
export type ReviewShiftSwapManagerDTO = z.infer<
  typeof ReviewShiftSwapManagerSchema
>;
