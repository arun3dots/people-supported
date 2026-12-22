import { z } from "zod";

export const accessSlugSchema = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/);
export const accessServiceTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43,128}$/);
const permission = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9]*\.[a-zA-Z][a-zA-Z0-9]*$/)
  .max(100);
export const accessPermissionsSchema = z
  .array(permission)
  .max(256)
  .refine(
    (items) => new Set(items).size === items.length,
    "Duplicate permissions",
  );

export const supportedLivingAccessCatalog = [
  "riskAssessments.read",
  "riskAssessments.write",
  "riskAssessments.delete",
  "riskAssessments.approve",
  "riskAssessments.manageTemplates",
  "rota.read",
  "rota.write",
  "rota.publish",
  "rota.delete",
  "rota.overrideCompliance",
  "rota.manageRequests",
  "rota.manageAgency",
  "rota.managePolicy",
] as const;

export const accessActorSchema = z
  .object({
    issuer: z.string().url().max(300),
    subject: z.string().min(1).max(128),
    tenantId: z.string().uuid(),
    authenticatedAt: z.string().datetime(),
  })
  .strict();

export const accessDecisionSchema = z
  .object({
    permissions: accessPermissionsSchema,
    canManage: z.boolean(),
  })
  .strict();

const roleFields = {
  name: z.string().trim().min(2).max(80),
  permissions: accessPermissionsSchema,
};

export const accessRoleCreateSchema = z
  .object({
    key: accessSlugSchema,
    ...roleFields,
  })
  .strict();
export const accessRoleUpdateSchema = z
  .object({
    ...roleFields,
    version: z.number().int().positive(),
  })
  .strict();
export const accessRoleSchema = accessRoleCreateSchema
  .extend({
    version: z.number().int().positive(),
    editable: z.boolean(),
  })
  .strict();
export const accessMemberSchema = z
  .object({
    userId: z.string().uuid(),
    name: z.string().max(150).nullable(),
    roleKey: accessSlugSchema,
    enabled: z.boolean(),
    editable: z.boolean(),
    version: z.number().int().positive(),
  })
  .strict();
export const accessMemberUpdateSchema = z
  .object({
    roleKey: accessSlugSchema,
    enabled: z.boolean(),
    version: z.number().int().positive(),
  })
  .strict();
export const accessConsoleSchema = z
  .object({
    product: accessSlugSchema,
    permissions: accessPermissionsSchema,
    delegablePermissions: accessPermissionsSchema,
    roles: z.array(accessRoleSchema),
    members: z.array(accessMemberSchema),
  })
  .strict();

export const accessCreateCommandSchema = z
  .object({
    actor: accessActorSchema,
    role: accessRoleCreateSchema,
  })
  .strict();
export const accessUpdateCommandSchema = z
  .object({
    actor: accessActorSchema,
    role: accessRoleUpdateSchema,
  })
  .strict();
export const accessMemberCommandSchema = z
  .object({
    actor: accessActorSchema,
    membership: accessMemberUpdateSchema,
  })
  .strict();

export type AccessActor = z.infer<typeof accessActorSchema>;
export type AccessDecision = z.infer<typeof accessDecisionSchema>;
export type AccessRoleCreate = z.infer<typeof accessRoleCreateSchema>;
export type AccessRoleUpdate = z.infer<typeof accessRoleUpdateSchema>;
export type AccessRole = z.infer<typeof accessRoleSchema>;
export type AccessMember = z.infer<typeof accessMemberSchema>;
export type AccessMemberUpdate = z.infer<typeof accessMemberUpdateSchema>;
export type AccessConsole = z.infer<typeof accessConsoleSchema>;
export type AccessCreateCommand = z.infer<typeof accessCreateCommandSchema>;
export type AccessUpdateCommand = z.infer<typeof accessUpdateCommandSchema>;
export type AccessMemberCommand = z.infer<typeof accessMemberCommandSchema>;

const staffEnrollmentKey = z.object({
  productUserId: z.string().uuid(),
  tenantId: z.string().uuid(),
});

export const reserveAccessStaffSchema = z
  .object({
    actor: accessActorSchema,
    productUserId: staffEnrollmentKey.shape.productUserId,
    roleKey: accessSlugSchema,
  })
  .strict();

export const completeAccessStaffSchema = staffEnrollmentKey
  .extend({
    issuer: accessActorSchema.shape.issuer,
    subject: accessActorSchema.shape.subject,
    roleKey: accessSlugSchema,
    name: z.string().trim().min(2).max(150),
  })
  .strict();

export const accessStaffResultSchema = z
  .object({ ok: z.literal(true) })
  .strict();
export type ReserveAccessStaff = z.infer<typeof reserveAccessStaffSchema>;
export type CompleteAccessStaff = z.infer<typeof completeAccessStaffSchema>;

export const accessDirectoryOperationSchema = z.enum([
  "invite",
  "disable",
  "enable",
  "reset-password",
  "reset-mfa",
]);

export const accessDirectoryEnsureSchema = z
  .object({
    tenantId: z.string().uuid(),
    productUserId: z.string().uuid(),
    email: z.string().trim().email().max(254),
    fullName: z.string().trim().min(2).max(150),
    subject: z.string().uuid().nullable().optional(),
    providerUsername: z.string().min(1).max(128).nullable().optional(),
  })
  .strict();

export const accessDirectoryIdentitySchema = z
  .object({
    username: z.string().min(1).max(128),
    subject: z.string().uuid(),
    existing: z.boolean().optional(),
    confirmed: z.boolean().optional(),
  })
  .strict();

export const accessDirectoryOperateResultSchema = z
  .object({
    ok: z.literal(true),
    alreadyConfirmed: z.boolean().optional(),
    globalDisableSkipped: z.boolean().optional(),
  })
  .strict();

export const accessDirectoryOperateSchema = z
  .object({
    tenantId: z.string().uuid(),
    productUserId: z.string().uuid(),
    email: z.string().trim().email().max(254),
    subject: z.string().uuid(),
    providerUsername: z.string().min(1).max(128),
    operation: accessDirectoryOperationSchema,
  })
  .strict();

export type AccessDirectoryOperation = z.infer<
  typeof accessDirectoryOperationSchema
>;
export type AccessDirectoryEnsure = z.infer<typeof accessDirectoryEnsureSchema>;
export type AccessDirectoryIdentity = z.infer<
  typeof accessDirectoryIdentitySchema
>;
export type AccessDirectoryOperate = z.infer<
  typeof accessDirectoryOperateSchema
>;
export type AccessDirectoryOperateResult = z.infer<
  typeof accessDirectoryOperateResultSchema
>;

export const accessOAuthAppSchema = z.enum(["web", "superadmin"]);
const oneTimeTokenSchema = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);

export const accessOAuthStartSchema = z
  .object({
    app: accessOAuthAppSchema.default("web"),
    reauthenticate: z.boolean().default(false),
  })
  .strict();

export const accessOAuthStartResultSchema = z
  .object({
    url: z.string().url().max(2048),
    binding: oneTimeTokenSchema,
  })
  .strict();

export const accessOAuthExchangeSchema = z
  .object({
    app: accessOAuthAppSchema.default("web"),
    state: oneTimeTokenSchema,
    code: z.string().min(1).max(2048),
    binding: oneTimeTokenSchema,
  })
  .strict();

export const accessOAuthRefreshSchema = z
  .object({
    app: accessOAuthAppSchema.default("web"),
    subject: z.string().uuid(),
    refreshToken: z.string().min(1).max(8192),
  })
  .strict();

export const accessOAuthRevokeSchema = z
  .object({
    app: accessOAuthAppSchema.default("web"),
    refreshToken: z.string().min(1).max(8192).optional(),
  })
  .strict();

export const accessOAuthIdentitySchema = z
  .object({
    subject: z.string().uuid(),
    authenticatedAt: z.string().datetime(),
    refreshToken: z.string().min(1).max(8192),
    mfaVerified: z.literal(true),
    email: z.string().email().optional(),
    emailVerified: z.boolean().optional(),
  })
  .strict();

export const accessOAuthRevokeResultSchema = z
  .object({
    signOutUrl: z.string().url().max(2048),
  })
  .strict();

export type AccessOAuthApp = z.infer<typeof accessOAuthAppSchema>;
export type AccessOAuthStart = z.infer<typeof accessOAuthStartSchema>;
export type AccessOAuthStartResult = z.infer<
  typeof accessOAuthStartResultSchema
>;
export type AccessOAuthExchange = z.infer<typeof accessOAuthExchangeSchema>;
export type AccessOAuthRefresh = z.infer<typeof accessOAuthRefreshSchema>;
export type AccessOAuthRevoke = z.infer<typeof accessOAuthRevokeSchema>;
export type AccessOAuthIdentity = z.infer<typeof accessOAuthIdentitySchema>;
export type AccessOAuthRevokeResult = z.infer<
  typeof accessOAuthRevokeResultSchema
>;
