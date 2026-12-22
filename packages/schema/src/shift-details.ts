import { z } from "zod";

export const ShiftDetailsResidentSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  roomNumber: z.string().optional().nullable(),
  bedNumber: z.string().optional().nullable(),
  careLevel: z.string().optional().nullable(),
  riskLevel: z.string().optional().nullable(),
  photoUrl: z.string().optional().nullable(),
  age: z.number().optional().nullable(),
  gender: z.string().optional().nullable(),
  flags: z.array(z.string()).optional(),
  notes: z.string().optional().nullable(),
});
export type ShiftDetailsResidentDTO = z.infer<
  typeof ShiftDetailsResidentSchema
>;

export const ShiftDetailsTaskSchema = z.object({
  id: z.string(),
  residentId: z.string(),
  residentName: z.string(),
  residentPhotoUrl: z.string().optional().nullable(),
  bedNumber: z.string().optional().nullable(),
  title: z.string(),
  description: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  priority: z.string().optional().nullable(),
  status: z.string(),
  scheduledTimeStr: z.string().optional().nullable(),
  time: z.string().optional().nullable(),
  timingStatus: z.string().optional().nullable(),
});
export type ShiftDetailsTaskDTO = z.infer<typeof ShiftDetailsTaskSchema>;

export const PreviousShiftHandoverSchema = z.object({
  id: z.string().optional(),
  staffId: z.string().optional(),
  shiftName: z.string().optional().nullable(),
  staffName: z.string().optional().nullable(),
  staffRole: z.string().optional().nullable(),
  staffAvatarUrl: z.string().optional().nullable(),
  startTime: z.union([z.string(), z.date()]).optional().nullable(),
  endTime: z.union([z.string(), z.date()]).optional().nullable(),
  handoverNotes: z.string(),
});
export type PreviousShiftHandoverDTO = z.infer<
  typeof PreviousShiftHandoverSchema
>;

export const NextShiftHandoverPersonSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  role: z.string(),
  shiftHours: z.string(),
  avatarUrl: z.string().optional().nullable(),
});
export type NextShiftHandoverPersonDTO = z.infer<
  typeof NextShiftHandoverPersonSchema
>;

export const NextShiftDetailsSchema = z.object({
  id: z.string(),
  name: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  timingFormatted: z.string().optional(),
  handoverPerson: NextShiftHandoverPersonSchema.optional().nullable(),
});
export type NextShiftDetailsDTO = z.infer<typeof NextShiftDetailsSchema>;

export const ShiftDetailsResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  wardName: z.string().optional().nullable(),
  startTime: z.union([z.string(), z.date()]),
  endTime: z.union([z.string(), z.date()]),
  formattedStartTime: z.string().optional().nullable(),
  formattedEndTime: z.string().optional().nullable(),
  rawStartTime: z.union([z.string(), z.date()]).optional().nullable(),
  rawEndTime: z.union([z.string(), z.date()]).optional().nullable(),
  timingFormatted: z.string(),
  durationFormatted: z.string().optional(),
  timeRemainingStr: z.string().optional().nullable(),
  status: z.string().optional(),
  isStarted: z.boolean().optional(),
  isContinuing: z.boolean().optional(),
  hasContinuousNextShift: z.boolean().optional(),
  actualStartTime: z.union([z.string(), z.date()]).optional().nullable(),
  actualEndTime: z.union([z.string(), z.date()]).optional().nullable(),
  tasksCompleted: z.number(),
  tasksTotal: z.number(),
  tasksPending: z.number().optional(),
  incidentCount: z.number().optional(),
  shiftNotes: z.string().optional().nullable(),
  handoverNotes: z.string().optional().nullable(),
  previousShiftHandover: PreviousShiftHandoverSchema.optional().nullable(),
  previousShiftHandovers: z.array(PreviousShiftHandoverSchema).optional(),
  nextShift: NextShiftDetailsSchema.optional().nullable(),
  assignedResidents: z.array(ShiftDetailsResidentSchema).optional(),
  tasks: z.array(ShiftDetailsTaskSchema).optional(),
});
export type ShiftDetailsResponseDTO = z.infer<
  typeof ShiftDetailsResponseSchema
>;

export const ActiveShiftItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  wardName: z.string().optional().nullable(),
  startTime: z.union([z.string(), z.date()]),
  endTime: z.union([z.string(), z.date()]),
  formattedStartTime: z.string().optional().nullable(),
  formattedEndTime: z.string().optional().nullable(),
  timingFormatted: z.string().optional().nullable(),
  rawStartTime: z.union([z.string(), z.date()]).optional().nullable(),
  rawEndTime: z.union([z.string(), z.date()]).optional().nullable(),
  actualStartedTime: z.string().optional().nullable(),
  timeRemainingStr: z.string().optional().nullable(),
  isStarted: z.boolean().optional(),
  isCompleted: z.boolean().optional(),
  isContinuing: z.boolean().optional(),
  hasContinuousNextShift: z.boolean().optional(),
  status: z.string().optional(),
  shiftStatus: z.string().optional(),
  tasksCompleted: z.number().optional(),
  tasksTotal: z.number().optional(),
  incidentCount: z.number().optional(),
});
export type ActiveShiftItemDTO = z.infer<typeof ActiveShiftItemSchema>;

export const ActiveShiftResponseSchema = z.object({
  active: ActiveShiftItemSchema.nullable(),
  next: ActiveShiftItemSchema.nullable(),
  lastCompleted: ActiveShiftItemSchema.nullable().optional(),
});
export type ActiveShiftResponseDTO = z.infer<typeof ActiveShiftResponseSchema>;

export const StaffAllocationWingSchema = z.object({
  id: z.string(),
  name: z.string(),
  branchId: z.string(),
  branchName: z.string().nullable(),
});
export type StaffAllocationWingDTO = z.infer<typeof StaffAllocationWingSchema>;

export const StaffAllocationCareMixSchema = z.object({
  sharedHours: z.number(),
  oneToOneHours: z.number(),
  twoToOneHours: z.number(),
  sleepInHours: z.number(),
  wakingNightHours: z.number(),
});
export type StaffAllocationCareMixDTO = z.infer<
  typeof StaffAllocationCareMixSchema
>;

export const StaffAllocationItemSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  email: z.string(),
  roleName: z.string(),
  contractType: z.string().nullable(),
  contractedHoursPerWeek: z.number(),
  isActive: z.boolean(),
  isOnLeave: z.boolean(),
  assignedWings: z.array(StaffAllocationWingSchema),
  allocatedPropertyNames: z.array(z.string()),
  assignedResidentsCount: z.number(),
  scheduledShiftsCount: z.number(),
  scheduledHours: z.number(),
  utilizationPercent: z.number(),
  careMix: StaffAllocationCareMixSchema,
  assignmentType: z.string(),
  availability: z.enum(["Inactive", "On Leave", "Fully Booked", "Available"]),
});
export type StaffAllocationItemDTO = z.infer<typeof StaffAllocationItemSchema>;

export const PropertyAllocationSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  branchId: z.string(),
  branchName: z.string().nullable(),
  assignedStaffCount: z.number(),
  scheduledShiftsCount: z.number(),
  activeResidentsCount: z.number(),
  isCovered: z.boolean(),
});
export type PropertyAllocationSummaryDTO = z.infer<
  typeof PropertyAllocationSummarySchema
>;

export const StaffAllocationSummarySchema = z.object({
  totalStaff: z.number(),
  assignedStaffCount: z.number(),
  onLeaveCount: z.number(),
  availableStaffCount: z.number(),
  activeSchemes: z.number(),
  totalProperties: z.number(),
  coveredProperties: z.number(),
  unfilledShiftsCount: z.number(),
  totalScheduledHours: z.number(),
});
export type StaffAllocationSummaryDTO = z.infer<
  typeof StaffAllocationSummarySchema
>;

export const StaffAllocationResponseSchema = z.object({
  summary: StaffAllocationSummarySchema,
  staff: z.array(StaffAllocationItemSchema),
  properties: z.array(PropertyAllocationSummarySchema),
});
export type StaffAllocationResponseDTO = z.infer<
  typeof StaffAllocationResponseSchema
>;
