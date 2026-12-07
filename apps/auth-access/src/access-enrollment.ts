import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type {
  AccessProductSync,
  AccessProductSyncResult,
  AccessProductTenantsResult,
  AccessTenantBootstrapAdmin,
  AccessTenantBootstrapAdminResult,
  AccessTenantEnroll,
  AccessTenantEnrollResult,
  AccessTenantSummary,
} from "@repo/schema";
import type { Tx } from "./access-store.helpers";

const poolPattern = /^[a-z]{2}(?:-[a-z0-9]+)+-\d_[a-zA-Z0-9]+$/;

export function resolveConfiguredAccessIssuer(
  env: NodeJS.ProcessEnv,
): string | undefined {
  const testIssuer = env.COGNITO_TEST_ISSUER?.trim();
  if (testIssuer) {
    if (env.NODE_ENV !== "test") {
      throw new Error("Invalid COGNITO_TEST_ISSUER.");
    }
    const url = new URL(testIssuer);
    const host = url.hostname.toLowerCase();
    const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(host);
    if (
      url.protocol !== "http:" ||
      !isLocal ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    ) {
      throw new Error("Invalid COGNITO_TEST_ISSUER.");
    }
    return url.origin;
  }

  const poolId = env.COGNITO_USER_POOL_ID?.trim();
  if (!poolId) return undefined;
  if (!poolPattern.test(poolId)) {
    throw new Error("Invalid COGNITO_USER_POOL_ID.");
  }
  const region = poolId.split("_")[0];
  if (!region || (env.COGNITO_REGION && env.COGNITO_REGION !== region)) {
    throw new Error("Invalid COGNITO_REGION.");
  }
  return `https://cognito-idp.${region}.amazonaws.com/${poolId}`;
}

export async function syncAccessProduct(
  tx: Tx,
  productKey: string,
  input: AccessProductSync,
  configuredIssuer?: string,
): Promise<AccessProductSyncResult> {
  if (configuredIssuer && input.issuer && input.issuer !== configuredIssuer) {
    throw new ConflictException(
      "Product issuer does not match configured Cognito issuer.",
    );
  }
  const issuer = configuredIssuer ?? input.issuer;
  if (!issuer) {
    throw new BadRequestException("Product issuer is required.");
  }

  const existing = await tx.accessProduct.findUnique({
    where: { key: productKey },
  });
  if (!existing) {
    await tx.accessProduct.create({
      data: { key: productKey, issuer, permissions: input.permissions },
    });
    return {
      product: productKey,
      issuer,
      permissions: input.permissions,
      created: true,
      updated: false,
    };
  }
  if (existing.issuer !== issuer) {
    throw new ConflictException("Product issuer cannot be changed.");
  }
  const unchanged =
    existing.permissions.length === input.permissions.length &&
    existing.permissions.every((p, index) => p === input.permissions[index]);
  if (unchanged) {
    return {
      product: productKey,
      issuer,
      permissions: input.permissions,
      created: false,
      updated: false,
    };
  }

  await tx.accessProduct.update({
    where: { key: productKey },
    data: { permissions: input.permissions },
  });
  return {
    product: productKey,
    issuer,
    permissions: input.permissions,
    created: false,
    updated: true,
  };
}

export async function listAccessProductTenants(
  db: Tx,
  productKey: string,
): Promise<AccessProductTenantsResult> {
  const product = await db.accessProduct.findUnique({
    where: { key: productKey },
    include: {
      tenants: {
        select: { tenantId: true, enabled: true },
        orderBy: { tenantId: "asc" },
      },
    },
  });
  if (!product) {
    throw new NotFoundException("Product is not registered.");
  }
  return {
    product: product.key,
    issuer: product.issuer,
    permissions: product.permissions,
    tenants: product.tenants,
  };
}

export async function enrollAccessTenant(
  tx: Tx,
  productKey: string,
  input: AccessTenantEnroll,
  source: "api" | "operator",
): Promise<AccessTenantEnrollResult> {
  const roleKeys = new Set(input.roles.map((role) => role.key));
  const subjects = new Set(input.users.map((user) => user.subject));
  if (
    roleKeys.size !== input.roles.length ||
    subjects.size !== input.users.length ||
    input.users.some((user) => !roleKeys.has(user.roleKey)) ||
    (input.users.length > 0 && !input.users.some((user) => user.canManage))
  ) {
    throw new BadRequestException(
      "Enrollment requires unique roles, unique subjects, and an administrator when users are supplied.",
    );
  }

  const product = await tx.accessProduct.findUnique({
    where: { key: productKey },
  });
  if (!product) {
    throw new NotFoundException("Product is not registered.");
  }
  if (
    input.roles.some((role) =>
      role.permissions.some((perm) => !product.permissions.includes(perm)),
    )
  ) {
    throw new BadRequestException(
      "Role permissions must be registered on the product.",
    );
  }

  const scope = { productKey, tenantId: input.tenantId };
  await tx.accessTenant.create({ data: scope });
  await tx.accessRole.createMany({
    data: input.roles.map((role) => ({ ...scope, ...role })),
  });
  await tx.accessAudit.create({
    data: {
      ...scope,
      action: "tenant.enrolled",
      target: input.tenantId,
      changes: { roles: input.roles.map((role) => role.key), source },
    },
  });

  for (const { subject, name, roleKey, canManage } of input.users) {
    const user = await tx.accessUser.upsert({
      where: { issuer_subject: { issuer: product.issuer, subject } },
      update: {},
      create: { issuer: product.issuer, subject, name },
    });
    await tx.accessMembership.create({
      data: { ...scope, userId: user.id, roleKey, canManage },
    });
    await tx.accessAudit.create({
      data: {
        ...scope,
        action: "membership.bootstrapped",
        target: user.id,
        changes: { roleKey, canManage, source },
      },
    });
  }

  return {
    product: productKey,
    tenantId: input.tenantId,
    enabled: true,
    rolesCount: input.roles.length,
    membersCount: input.users.length,
  };
}

export async function bootstrapAccessTenantAdmin(
  tx: Tx,
  productKey: string,
  tenantId: string,
  input: AccessTenantBootstrapAdmin,
): Promise<AccessTenantBootstrapAdminResult> {
  const lockKey = `access-tenant-admin:${productKey}:${tenantId}`;
  await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

  const scope = { productKey, tenantId };
  const tenant = await tx.accessTenant.findUnique({
    where: { productKey_tenantId: scope },
    include: { product: true },
  });
  if (!tenant?.enabled) {
    throw new ForbiddenException("Tenant is unavailable.");
  }

  const adminCount = await tx.accessMembership.count({
    where: { ...scope, canManage: true },
  });
  if (adminCount > 0) {
    throw new ConflictException("Tenant already has an administrator.");
  }

  const role = await tx.accessRole.findUnique({
    where: { productKey_tenantId_key: { ...scope, key: input.roleKey } },
  });
  if (!role) {
    throw new NotFoundException("Role unavailable.");
  }

  const user = await tx.accessUser.upsert({
    where: {
      issuer_subject: {
        issuer: tenant.product.issuer,
        subject: input.subject,
      },
    },
    update: {},
    create: {
      issuer: tenant.product.issuer,
      subject: input.subject,
      name: input.name,
    },
  });
  if (!user.enabled) {
    throw new ForbiddenException("Identity is unavailable.");
  }

  const existingMembership = await tx.accessMembership.findUnique({
    where: { productKey_tenantId_userId: { ...scope, userId: user.id } },
    select: { userId: true },
  });
  if (existingMembership) {
    throw new ConflictException("Identity already has a membership.");
  }

  await tx.accessMembership.create({
    data: { ...scope, userId: user.id, roleKey: role.key, canManage: true },
  });
  await tx.accessAudit.create({
    data: {
      ...scope,
      action: "membership.bootstrapped",
      target: user.id,
      changes: { roleKey: role.key, canManage: true, source: "api" },
    },
  });
  return { ok: true, userId: user.id };
}

export async function setAccessTenantStatus(
  tx: Tx,
  productKey: string,
  tenantId: string,
  enabled: boolean,
): Promise<AccessTenantSummary> {
  const scope = { productKey, tenantId };
  const current = await tx.accessTenant.findUnique({
    where: { productKey_tenantId: scope },
    select: { enabled: true },
  });
  if (!current) {
    throw new NotFoundException("Tenant is unavailable.");
  }
  if (current.enabled !== enabled) {
    await tx.accessTenant.update({
      where: { productKey_tenantId: scope },
      data: { enabled },
    });
    await tx.accessAudit.create({
      data: {
        ...scope,
        action: enabled ? "tenant.enabled" : "tenant.disabled",
        target: tenantId,
        changes: {
          before: { enabled: current.enabled },
          after: { enabled },
        },
      },
    });
  }
  return { tenantId, enabled };
}
