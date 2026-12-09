import { z } from "zod";
import {
  accessActorSchema,
  accessPermissionsSchema,
  accessRoleCreateSchema,
  accessSlugSchema,
} from "./auth-access";

export const accessProductSyncSchema = z
  .object({
    issuer: z.string().url().max(300).optional(),
    permissions: accessPermissionsSchema,
  })
  .strict();

export const accessProductSyncResultSchema = z
  .object({
    product: accessSlugSchema,
    issuer: z.string().url().max(300),
    permissions: accessPermissionsSchema,
    created: z.boolean(),
    updated: z.boolean(),
  })
  .strict();

export const accessBootstrapUserSchema = z
  .object({
    subject: z.string().min(1).max(128),
    name: z.string().trim().min(1).max(150).optional(),
    roleKey: accessSlugSchema,
    canManage: z.boolean().default(false),
  })
  .strict();

export const accessTenantEnrollSchema = z
  .object({
    tenantId: z.string().uuid(),
    roles: z.array(accessRoleCreateSchema).min(1).max(50),
    users: z.array(accessBootstrapUserSchema).max(100).default([]),
  })
  .strict();

export const accessTenantEnrollResultSchema = z
  .object({
    product: accessSlugSchema,
    tenantId: z.string().uuid(),
    enabled: z.boolean(),
    rolesCount: z.number().int().nonnegative(),
    membersCount: z.number().int().nonnegative(),
  })
  .strict();

export const accessTenantBootstrapAdminSchema = z
  .object({
    subject: z.string().min(1).max(128),
    name: z.string().trim().min(1).max(150).optional(),
    roleKey: accessSlugSchema,
  })
  .strict();

export const accessTenantBootstrapAdminResultSchema = z
  .object({
    ok: z.literal(true),
    userId: z.string().uuid(),
  })
  .strict();

export const accessTenantStatusSchema = z
  .object({
    enabled: z.boolean(),
  })
  .strict();

export const accessTenantSummarySchema = z
  .object({
    tenantId: z.string().uuid(),
    enabled: z.boolean(),
  })
  .strict();

export const accessProductTenantsResultSchema = z
  .object({
    product: accessSlugSchema,
    issuer: z.string().url().max(300),
    permissions: accessPermissionsSchema,
    tenants: z.array(accessTenantSummarySchema),
  })
  .strict();

export type AccessProductSync = z.infer<typeof accessProductSyncSchema>;
export type AccessProductSyncResult = z.infer<
  typeof accessProductSyncResultSchema
>;
export type AccessBootstrapUser = z.infer<typeof accessBootstrapUserSchema>;
export type AccessTenantEnroll = z.infer<typeof accessTenantEnrollSchema>;
export type AccessTenantEnrollResult = z.infer<
  typeof accessTenantEnrollResultSchema
>;
export type AccessTenantBootstrapAdmin = z.infer<
  typeof accessTenantBootstrapAdminSchema
>;
export type AccessTenantBootstrapAdminResult = z.infer<
  typeof accessTenantBootstrapAdminResultSchema
>;
export type AccessTenantStatus = z.infer<typeof accessTenantStatusSchema>;
export type AccessTenantSummary = z.infer<typeof accessTenantSummarySchema>;
export type AccessProductTenantsResult = z.infer<
  typeof accessProductTenantsResultSchema
>;

export const accessInvitationStatusSchema = z.enum([
  "Pending",
  "Accepted",
  "Revoked",
  "Expired",
]);

export const accessInvitationCreateSchema = z
  .object({
    actor: accessActorSchema,
    email: z.string().trim().email().max(254),
    fullName: z.string().trim().min(2).max(150),
    roleKey: accessSlugSchema,
    expiresInHours: z.number().int().min(1).max(168).default(72),
  })
  .strict();

export const accessInvitationSummarySchema = z
  .object({
    id: z.string().uuid(),
    email: z.string().email().max(254),
    fullName: z.string().max(150),
    roleKey: accessSlugSchema,
    status: accessInvitationStatusSchema,
    existingIdentity: z.boolean(),
    expiresAt: z.string().datetime(),
    createdAt: z.string().datetime(),
    acceptedAt: z.string().datetime().nullable(),
  })
  .strict();

export const accessInvitationCreateResultSchema = z
  .object({
    invitation: accessInvitationSummarySchema,
    token: z.string().min(32).max(128),
  })
  .strict();

export const accessInvitationListSchema = z
  .object({
    actor: accessActorSchema,
  })
  .strict();

export const accessInvitationListResultSchema = z
  .object({
    invitations: z.array(accessInvitationSummarySchema),
  })
  .strict();

export const accessInvitationRevokeSchema = z
  .object({
    actor: accessActorSchema,
  })
  .strict();

export const accessInvitationAcceptSchema = z
  .object({
    token: z.string().min(32).max(128),
    productUserId: z.string().uuid().optional(),
  })
  .strict();

export const accessInvitationAcceptResultSchema = z
  .object({
    ok: z.literal(true),
    invitationId: z.string().uuid(),
    tenantId: z.string().uuid(),
    roleKey: accessSlugSchema,
    subject: z.string().uuid(),
    username: z.string().min(1).max(128),
    email: z.string().email().max(254),
    fullName: z.string().max(150),
    alreadyConfirmed: z.boolean(),
  })
  .strict();

export type AccessInvitationStatus = z.infer<
  typeof accessInvitationStatusSchema
>;
export type AccessInvitationCreate = z.infer<
  typeof accessInvitationCreateSchema
>;
export type AccessInvitationSummary = z.infer<
  typeof accessInvitationSummarySchema
>;
export type AccessInvitationCreateResult = z.infer<
  typeof accessInvitationCreateResultSchema
>;
export type AccessInvitationList = z.infer<typeof accessInvitationListSchema>;
export type AccessInvitationListResult = z.infer<
  typeof accessInvitationListResultSchema
>;
export type AccessInvitationRevoke = z.infer<
  typeof accessInvitationRevokeSchema
>;
export type AccessInvitationAccept = z.infer<
  typeof accessInvitationAcceptSchema
>;
export type AccessInvitationAcceptResult = z.infer<
  typeof accessInvitationAcceptResultSchema
>;
