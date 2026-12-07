import { z } from "zod";
import {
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
