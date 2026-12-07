import { ForbiddenException } from "@nestjs/common";
import type { AccessActor, AccessConsole } from "@repo/schema";
import type { AccessPrisma } from "./access-db";

export type Tx = AccessPrisma.TransactionClient;
export type Scope = { productKey: string; tenantId: string };

export async function resolveActor(db: Tx, productKey: string, actor: AccessActor) {
  const scope: Scope = { productKey, tenantId: actor.tenantId };
  const authenticatedAt = new Date(actor.authenticatedAt);
  const membership = await db.accessMembership.findFirst({
    where: {
      ...scope,
      enabled: true,
      OR: [{ revokedBefore: null }, { revokedBefore: { lt: authenticatedAt } }],
      tenant: { enabled: true, product: { issuer: actor.issuer } },
      user: {
        issuer: actor.issuer,
        subject: actor.subject,
        enabled: true,
        OR: [
          { revokedBefore: null },
          { revokedBefore: { lt: authenticatedAt } },
        ],
      },
    },
    include: { role: true, tenant: { include: { product: true } } },
  });
  if (!membership) throw new ForbiddenException("Membership unavailable.");
  const catalog = membership.tenant.product.permissions;
  const permissions = membership.role.permissions.filter((p) =>
    catalog.includes(p),
  );
  return { scope, membership, catalog, permissions };
}

export type Manager = Awaited<ReturnType<typeof resolveActor>>;

export function canDelegate(manager: Manager, permissions: string[]) {
  return permissions.every((p) => manager.permissions.includes(p));
}

export function canEditRole(
  manager: Manager,
  role: { key: string; permissions: string[] },
) {
  return (
    role.key !== manager.membership.roleKey &&
    canDelegate(manager, role.permissions)
  );
}

export function canEditMember(
  manager: Manager,
  member: { canManage: boolean; role: { permissions: string[] } },
) {
  return !member.canManage && canDelegate(manager, member.role.permissions);
}

export async function requireManager(
  db: Tx,
  product: string,
  actor: AccessActor,
) {
  const manager = await resolveActor(db, product, actor);
  if (!manager.membership.canManage)
    throw new ForbiddenException("Access administration permission required.");
  return manager;
}

export async function snapshot(
  db: Tx,
  manager: Manager,
): Promise<AccessConsole> {
  const roles = await db.accessRole.findMany({
    where: manager.scope,
    orderBy: [{ name: "asc" }, { key: "asc" }],
    include: {
      _count: { select: { memberships: { where: { canManage: true } } } },
    },
  });
  const members = await db.accessMembership.findMany({
    where: manager.scope,
    include: { user: { select: { name: true } }, role: true },
    orderBy: [{ user: { name: "asc" } }, { userId: "asc" }],
  });
  return {
    product: manager.scope.productKey,
    permissions: manager.catalog,
    delegablePermissions: manager.permissions,
    roles: roles.map(({ key, name, permissions, version, _count }) => ({
      key,
      name,
      permissions,
      version,
      editable:
        _count.memberships === 0 && canEditRole(manager, { key, permissions }),
    })),
    members: members.map((member) => ({
      userId: member.userId,
      name: member.user.name,
      roleKey: member.roleKey,
      enabled: member.enabled,
      version: member.version,
      editable: canEditMember(manager, member),
    })),
  };
}

export async function audit(
  db: Tx,
  manager: Manager,
  action: string,
  target: string,
  changes: AccessPrisma.InputJsonObject,
) {
  await db.accessAudit.create({
    data: {
      ...manager.scope,
      actorUserId: manager.membership.userId,
      action,
      target,
      changes,
    },
  });
}
