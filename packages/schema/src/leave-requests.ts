import { z } from "zod";

export const LeaveTypeEnum = z.enum([
  "Annual Leave",
  "Sick Leave",
  "Compassionate",
  "Training",
  "TOIL",
  "Unpaid",
]);
export type LeaveType = z.infer<typeof LeaveTypeEnum>;

export const LeaveStatusEnum = z.enum([
  "Pending",
  "Approved",
  "Declined",
  "Cancelled",
]);
export type LeaveStatus = z.infer<typeof LeaveStatusEnum>;

export const LeaveRequestSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional().nullable(),
  staffId: z.string().uuid(),
  type: LeaveTypeEnum,
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  isPartialDay: z.boolean().optional(),
  startTime: z.union([z.string(), z.date()]).optional().nullable(),
  endTime: z.union([z.string(), z.date()]).optional().nullable(),
  reason: z.string().optional().nullable(),
  status: LeaveStatusEnum.default("Pending"),
});

export type LeaveRequestDTO = z.infer<typeof LeaveRequestSchema>;
export const CreateLeaveRequestSchema = LeaveRequestSchema.omit({
  id: true,
  status: true,
});
export type CreateLeaveRequestDTO = z.infer<typeof CreateLeaveRequestSchema>;

export const UpdateLeaveRequestStatusSchema = z.object({
  status: z.enum(["Approved", "Declined", "Cancelled"]),
  adminNotes: z.string().optional().nullable(),
});
export type UpdateLeaveRequestStatusDTO = z.infer<
  typeof UpdateLeaveRequestStatusSchema
>;
