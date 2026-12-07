import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import {
  AccessPrisma,
  createAccessDatabase,
  requireDatabaseUrl,
} from "./access-db";
import type {
  AccessActor,
  AccessDecision,
  AccessMemberUpdate,
  AccessProductSync,
  AccessRoleCreate,
  AccessRoleUpdate,
  AccessTenantBootstrapAdmin,
  AccessTenantEnroll,
  CompleteAccessStaff,
  ReserveAccessStaff,
} from "@repo/schema";
import {
  bootstrapAccessTenantAdmin,
  enrollAccessTenant,
  listAccessProductTenants,
  resolveConfiguredAccessIssuer,
  setAccessTenantStatus,
  syncAccessProduct,
} from "./access-enrollment";
import {
  completeStaffEnrollment,
  reserveStaffEnrollment,
} from "./access-staff-enrollment";
import {
  audit,
  canDelegate,
  canEditMember,
  canEditRole,
  requireManager,
  resolveActor,
  snapshot,
  type Manager,
  type Tx,
} from "./access-store.helpers";

@Injectable()
export class AccessStore implements OnModuleInit, OnModuleDestroy {
  private readonly db = createAccessDatabase(requireDatabaseUrl(process.env));
  private readonly configuredIssuer = resolveConfiguredAccessIssuer(
    process.env,
  );

  onModuleInit() {
    return this.db.$connect();
  }

  onModuleDestroy() {
    return this.db.$disconnect();
  }

  async assertEnabledTenant(productKey: string, tenantId: string) {
    const tenant = await this.db.accessTenant.findUnique({
      where: { productKey_tenantId: { productKey, tenantId } },
      select: { enabled: true },
    });
    if (!tenant?.enabled) {
      throw new ForbiddenException("Tenant is unavailable.");
    }
  }

  syncProduct(productKey: string, input: AccessProductSync) {
    return this.enroll((tx) =>
      syncAccessProduct(tx, productKey, input, this.configuredIssuer),
    );
  }

  listTenants(productKey: string) {
    return this.db.$transaction(
      (tx) => listAccessProductTenants(tx, productKey),
      { isolationLevel: "RepeatableRead" },
    );
  }

  enrollTenant(productKey: string, input: AccessTenantEnroll) {
    return this.enroll((tx) =>
      enrollAccessTenant(tx, productKey, input, "api"),
    );
  }

  bootstrapTenantAdmin(
    productKey: string,
    tenantId: string,
    input: AccessTenantBootstrapAdmin,
  ) {
    return this.enroll((tx) =>
      bootstrapAccessTenantAdmin(tx, productKey, tenantId, input),
    );
  }

  setTenantStatus(productKey: string, tenantId: string, enabled: boolean) {
    return this.enroll((tx) =>
      setAccessTenantStatus(tx, productKey, tenantId, enabled),
    );
  }

  async storeLoginAttempt(data: {
    stateHash: string;
    productKey: string;
    appKey: string;
    bindingHash: string;
    nonceHash: string;
    sealedVerifier: string;
    expiresAt: Date;
  }) {
    const now = new Date();
    await this.db.$transaction([
      this.db.accessLoginAttempt.deleteMany({
        where: { expiresAt: { lte: now } },
      }),
      this.db.accessLoginAttempt.create({ data }),
    ]);
  }

  async consumeLoginAttempt(where: {
    stateHash: string;
    productKey: string;
    appKey: string;
    bindingHash: string;
  }) {
    const now = new Date();
    return this.db.$transaction(async (tx) => {
      const attempt = await tx.accessLoginAttempt.findFirst({
        where: { ...where, expiresAt: { gt: now } },
        select: { nonceHash: true, sealedVerifier: true },
      });
      if (!attempt) return null;
      const deleted = await tx.accessLoginAttempt.deleteMany({
        where: { ...where, expiresAt: { gt: now } },
      });
      return deleted.count === 1 ? attempt : null;
    });
  }

  reserveStaff(product: string, input: ReserveAccessStaff) {
    return this.enroll((tx) =>
      requireManager(tx, product, input.actor).then((manager) =>
        reserveStaffEnrollment(
          tx,
          manager.scope,
          input,
          manager.membership.userId,
          manager.permissions,
        ),
      ),
    );
  }

  completeStaff(productKey: string, input: CompleteAccessStaff) {
    return this.enroll((tx) =>
      completeStaffEnrollment(
        tx,
        { productKey, tenantId: input.tenantId },
        input,
      ),
    );
  }

  private async enroll<T>(operation: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.db.$transaction(operation, {
        isolationLevel: "Serializable",
      });
    } catch (error) {
      if (
        error instanceof AccessPrisma.PrismaClientKnownRequestError &&
        ["P2002", "P2034"].includes(error.code)
      ) {
        throw new ConflictException(
          "Enrollment conflicts with an existing access record.",
        );
      }
      throw error;
    }
  }

  async check(product: string, actor: AccessActor): Promise<AccessDecision> {
    return this.db.$transaction(
      async (tx) => {
        const { permissions, membership } = await resolveActor(
          tx,
          product,
          actor,
        );
        return { permissions, canManage: membership.canManage };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  console(product: string, actor: AccessActor) {
    return this.db.$transaction(
      async (tx) => snapshot(tx, await requireManager(tx, product, actor)),
      {
        isolationLevel: "RepeatableRead",
      },
    );
  }

  createRole(product: string, actor: AccessActor, role: AccessRoleCreate) {
    return this.write(product, actor, async (tx, manager) => {
      if (!canDelegate(manager, role.permissions))
        throw new ForbiddenException("Role permissions exceed delegation.");
      await tx.accessRole.create({ data: { ...manager.scope, ...role } });
      await audit(tx, manager, "role.created", role.key, role);
    });
  }

  updateRole(
    product: string,
    actor: AccessActor,
    key: string,
    role: AccessRoleUpdate,
  ) {
    return this.write(product, actor, async (tx, manager) => {
      const current = await tx.accessRole.findUnique({
        where: { productKey_tenantId_key: { ...manager.scope, key } },
        include: {
          _count: { select: { memberships: { where: { canManage: true } } } },
        },
      });
      if (!current) throw new NotFoundException("Role unavailable.");
      if (
        current._count.memberships ||
        !canEditRole(manager, current) ||
        !canDelegate(manager, role.permissions)
      ) {
        throw new ForbiddenException("Role permissions exceed delegation.");
      }
      if (current.version !== role.version) throw new ConflictException();
      await tx.accessRole.update({
        where: {
          productKey_tenantId_key: { ...manager.scope, key },
          version: role.version,
        },
        data: {
          name: role.name,
          permissions: role.permissions,
          version: { increment: 1 },
        },
      });
      await audit(tx, manager, "role.updated", key, {
        before: { name: current.name, permissions: current.permissions },
        after: { name: role.name, permissions: role.permissions },
      });
    });
  }

  updateMembership(
    product: string,
    actor: AccessActor,
    userId: string,
    membership: AccessMemberUpdate,
  ) {
    return this.write(product, actor, async (tx, manager) => {
      const current = await tx.accessMembership.findUnique({
        where: { productKey_tenantId_userId: { ...manager.scope, userId } },
        include: { role: true },
      });
      const role = await tx.accessRole.findUnique({
        where: {
          productKey_tenantId_key: {
            ...manager.scope,
            key: membership.roleKey,
          },
        },
      });
      if (!current || !role)
        throw new NotFoundException("Membership or role unavailable.");
      if (
        !canEditMember(manager, current) ||
        !canDelegate(manager, role.permissions)
      ) {
        throw new ForbiddenException(
          "Membership permissions exceed delegation.",
        );
      }
      if (current.version !== membership.version) throw new ConflictException();
      await tx.accessMembership.update({
        where: {
          productKey_tenantId_userId: { ...manager.scope, userId },
          version: membership.version,
        },
        data: {
          roleKey: role.key,
          enabled: membership.enabled,
          ...(current.enabled && !membership.enabled
            ? { revokedBefore: new Date() }
            : {}),
          version: { increment: 1 },
        },
      });
      await audit(tx, manager, "membership.updated", userId, {
        before: { roleKey: current.roleKey, enabled: current.enabled },
        after: { roleKey: role.key, enabled: membership.enabled },
      });
    });
  }

  private async write(
    product: string,
    actor: AccessActor,
    operation: (tx: Tx, manager: Manager) => Promise<void>,
  ) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          const manager = await requireManager(tx, product, actor);
          await operation(tx, manager);
          return snapshot(tx, manager);
        },
        { isolationLevel: "Serializable" },
      );
    } catch (error) {
      if (
        error instanceof AccessPrisma.PrismaClientKnownRequestError &&
        ["P2002", "P2025", "P2034"].includes(error.code)
      ) {
        throw new ConflictException("Access policy changed or already exists.");
      }
      throw error;
    }
  }
}
