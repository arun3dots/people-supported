import { z } from "zod";
import { nmcPinSchema } from "./staff";

export const OpenShiftChannelEnum = z.enum([
  "InternalPool",
  "BankPool",
  "DirectOffer",
]);
export type OpenShiftChannelDTO = z.infer<typeof OpenShiftChannelEnum>;

export const OpenShiftOfferStatusEnum = z.enum([
  "Open",
  "Claimed",
  "Approved",
  "Rejected",
  "Expired",
  "Withdrawn",
]);
export type OpenShiftOfferStatusDTO = z.infer<typeof OpenShiftOfferStatusEnum>;

export const OpenShiftOfferSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  slotId: z.string().uuid(),
  targetUserId: z.string().uuid().optional().nullable(),
  channel: OpenShiftChannelEnum.default("InternalPool"),
  expiresAt: z.union([z.string(), z.date()]).optional().nullable(),
});
export type OpenShiftOfferDTO = z.infer<typeof OpenShiftOfferSchema>;

export const CreateOpenShiftOfferSchema = OpenShiftOfferSchema.omit({
  id: true,
});
export type CreateOpenShiftOfferDTO = z.infer<
  typeof CreateOpenShiftOfferSchema
>;

export const ClaimOpenShiftSchema = z.object({
  note: z.string().max(500).optional().nullable(),
});
export type ClaimOpenShiftDTO = z.infer<typeof ClaimOpenShiftSchema>;

export const ReviewOpenShiftOfferSchema = z.object({
  decision: z.enum(["Approved", "Rejected"]),
  reviewNote: z.string().max(500).optional().nullable(),
  overrideReason: z.string().trim().min(3).max(500).optional(),
});
export type ReviewOpenShiftOfferDTO = z.infer<
  typeof ReviewOpenShiftOfferSchema
>;

export const AgencyBookingStatusEnum = z.enum([
  "Requested",
  "Confirmed",
  "Attended",
  "Cancelled",
  "NoShow",
]);
export type AgencyBookingStatusDTO = z.infer<typeof AgencyBookingStatusEnum>;

export const AgencyBookingSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  slotId: z.string().uuid().optional(),
  agencyName: z.string().trim().min(2, "Agency name is required").max(120),
  workerName: z.string().trim().min(2, "Worker name is required").max(120),
  workerPhone: z.string().max(30).optional().nullable(),
  operationalRole: z.string().trim().min(1).max(80),
  nmcPin: nmcPinSchema,
  dbsVerified: z.boolean().default(false),
  rtwVerified: z.boolean().default(false),
  complianceNotes: z.string().max(1000).optional().nullable(),
  hourlyRate: z.preprocess(
    (v) => (v === "" ? null : v),
    z.coerce.number().min(0).max(5000).optional().nullable(),
  ),
  estimatedCost: z.preprocess(
    (v) => (v === "" ? null : v),
    z.coerce.number().min(0).max(500000).optional().nullable(),
  ),
  bookingRef: z.string().max(100).optional().nullable(),
  status: AgencyBookingStatusEnum.default("Confirmed"),
});
export type AgencyBookingDTO = z.infer<typeof AgencyBookingSchema>;

export const CreateAgencyBookingSchema = AgencyBookingSchema.omit({ id: true });
export type CreateAgencyBookingDTO = z.infer<typeof CreateAgencyBookingSchema>;

export const UpdateAgencyBookingSchema =
  CreateAgencyBookingSchema.partial();
export type UpdateAgencyBookingDTO = z.infer<typeof UpdateAgencyBookingSchema>;

export const CancelAgencyBookingSchema = z.object({
  reason: z.string().trim().min(3, "Cancellation reason is required").max(500),
  reopenSlot: z.boolean().default(true),
});
export type CancelAgencyBookingDTO = z.infer<typeof CancelAgencyBookingSchema>;

export const AgencySummaryQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});
export type AgencySummaryQueryDTO = z.infer<typeof AgencySummaryQuerySchema>;
