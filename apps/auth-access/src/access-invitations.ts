import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AccessActor,
  AccessInvitationAccept,
  AccessInvitationAcceptResult,
  AccessInvitationCreate,
  AccessInvitationCreateResult,
  AccessInvitationListResult,
} from "@repo/schema";
import { randomBytes } from "node:crypto";
import { AccessCognitoDirectory } from "./access-cognito-directory";
import {
  hashInviteToken,
  lockInviteScope,
  resolveInvitationStatus,
  toInvitationSummary,
} from "./access-invitations.helpers";
import { AccessStore } from "./access-store";
import { audit, canDelegate, requireManager } from "./access-store.helpers";

@Injectable()
export class AccessInvitationsService {
  constructor(
    private readonly store: AccessStore,
    private readonly directory: AccessCognitoDirectory,
  ) {}

  async createInvitation(
    productKey: string,
    input: AccessInvitationCreate,
  ): Promise<AccessInvitationCreateResult> {
    const email = input.email.trim().toLowerCase();
    const remoteSubject = await this.directory.findSubjectByEmail(email);

    return this.store.runSerializable(async (tx) => {
      const manager = await requireManager(tx, productKey, input.actor);
      const issuer = manager.membership.tenant.product.issuer;
      await lockInviteScope(tx, productKey, manager.scope.tenantId, email);

      const role = await tx.accessRole.findUnique({
        where: { productKey_tenantId_key: { ...manager.scope, key: input.roleKey } },
        include: {
          _count: { select: { memberships: { where: { canManage: true } } } },
        },
      });
      if (!role || role._count.memberships > 0 || !canDelegate(manager, role.permissions)) {
        throw new ForbiddenException("Invitation role is unavailable.");
      }

      const existingMembership = await tx.accessMembership.findFirst({
        where: {
          ...manager.scope,
          user: remoteSubject
            ? { OR: [{ issuer, email }, { issuer, subject: remoteSubject }] }
            : { issuer, email },
        },
        select: { userId: true },
      });
      if (existingMembership) {
        throw new ConflictException("User already has access to this organization.");
      }

      const now = new Date();
      await tx.accessInvitation.updateMany({
        where: {
          ...manager.scope,
          email,
          status: "Pending",
          expiresAt: { lte: now },
        },
        data: { status: "Expired" },
      });

      const activePending = await tx.accessInvitation.findFirst({
        where: { ...manager.scope, email, status: "Pending", expiresAt: { gt: now } },
        select: { id: true },
      });
      if (activePending) {
        throw new ConflictException("An active invitation already exists for this email.");
      }

      const existingUser = remoteSubject
        ? { id: remoteSubject }
        : await tx.accessUser.findFirst({ where: { issuer, email }, select: { id: true } });

      const token = randomBytes(32).toString("base64url");
      const created = await tx.accessInvitation.create({
        data: {
          ...manager.scope,
          email,
          fullName: input.fullName,
          roleKey: input.roleKey,
          tokenHash: hashInviteToken(token),
          status: "Pending",
          existingIdentity: Boolean(existingUser),
          invitedByUserId: manager.membership.userId,
          expiresAt: new Date(now.getTime() + input.expiresInHours * 3_600_000),
        },
      });

      await audit(tx, manager, "invitation.created", email, {
        invitationId: created.id,
        roleKey: input.roleKey,
        existingIdentity: created.existingIdentity,
      });

      return { invitation: toInvitationSummary(created, now), token };
    });
  }

  listInvitations(
    productKey: string,
    actor: AccessActor,
  ): Promise<AccessInvitationListResult> {
    return this.store.runRead(async (tx) => {
      const manager = await requireManager(tx, productKey, actor);
      const now = new Date();
      const rows = await tx.accessInvitation.findMany({
        where: manager.scope,
        orderBy: [{ createdAt: "desc" }],
        take: 100,
      });
      return { invitations: rows.map((row) => toInvitationSummary(row, now)) };
    });
  }

  revokeInvitation(productKey: string, invitationId: string, actor: AccessActor) {
    return this.store.runSerializable(async (tx) => {
      const manager = await requireManager(tx, productKey, actor);
      const current = await tx.accessInvitation.findFirst({
        where: { ...manager.scope, id: invitationId },
      });
      if (!current) throw new NotFoundException("Invitation unavailable.");
      const now = new Date();
      if (resolveInvitationStatus(current.status, current.expiresAt, now) !== "Pending") {
        throw new ConflictException("Invitation is no longer pending.");
      }
      await tx.accessInvitation.update({
        where: { id: current.id },
        data: { status: "Revoked", revokedAt: now },
      });
      await audit(tx, manager, "invitation.revoked", current.email, {
        invitationId: current.id,
      });
      return { ok: true as const };
    });
  }

  async acceptInvitation(
    productKey: string,
    input: AccessInvitationAccept,
  ): Promise<AccessInvitationAcceptResult> {
    const tokenHash = hashInviteToken(input.token);
    const pending = await this.store.runRead(async (tx) => {
      const row = await tx.accessInvitation.findUnique({
        where: { tokenHash },
        include: { tenant: { include: { product: true } } },
      });
      if (!row || row.productKey !== productKey) {
        throw new NotFoundException("Invitation unavailable.");
      }
      if (!row.tenant.enabled) throw new ForbiddenException("Tenant is unavailable.");
      if (row.status !== "Pending") throw new ConflictException("Invitation is no longer active.");
      if (row.expiresAt <= new Date()) throw new ConflictException("Invitation has expired.");
      return row;
    });

    const productUserId = input.productUserId ?? pending.id;
    const identity = await this.directory.ensureIdentity(productKey, {
      tenantId: pending.tenantId,
      productUserId,
      email: pending.email,
      fullName: pending.fullName,
    });

    let alreadyConfirmed = Boolean(identity.confirmed);
    if (!alreadyConfirmed) {
      const opResult = await this.directory.operate({
        tenantId: pending.tenantId,
        productUserId,
        email: pending.email,
        subject: identity.subject,
        providerUsername: identity.username,
        operation: "invite",
      });
      alreadyConfirmed = Boolean(opResult.alreadyConfirmed);
    }

    return this.store.runSerializable(async (tx) => {
      const current = await tx.accessInvitation.findUnique({
        where: { id: pending.id },
        include: { tenant: { include: { product: true } } },
      });
      if (!current || current.status !== "Pending" || current.expiresAt <= new Date()) {
        throw new ConflictException("Invitation is no longer active.");
      }
      if (!current.tenant.enabled) throw new ForbiddenException("Tenant is unavailable.");

      const role = await tx.accessRole.findUnique({
        where: {
          productKey_tenantId_key: { productKey, tenantId: current.tenantId, key: current.roleKey },
        },
      });
      if (!role) throw new NotFoundException("Invitation role is unavailable.");

      const issuer = current.tenant.product.issuer;
      const user = await tx.accessUser.upsert({
        where: { issuer_subject: { issuer, subject: identity.subject } },
        create: { issuer, subject: identity.subject, email: current.email, name: current.fullName },
        update: { email: current.email, name: current.fullName },
      });
      if (!user.enabled) throw new ForbiddenException("User identity is unavailable.");

      const duplicate = await tx.accessMembership.findUnique({
        where: { productKey_tenantId_userId: { productKey, tenantId: current.tenantId, userId: user.id } },
        select: { userId: true },
      });
      if (duplicate) throw new ConflictException("User already has access to this organization.");

      await tx.accessMembership.create({
        data: {
          productKey,
          tenantId: current.tenantId,
          userId: user.id,
          roleKey: current.roleKey,
          enabled: true,
          canManage: false,
        },
      });
      await tx.accessInvitation.update({
        where: { id: current.id },
        data: { status: "Accepted", acceptedAt: new Date(), acceptedBySub: identity.subject },
      });
      await tx.accessAudit.create({
        data: {
          productKey,
          tenantId: current.tenantId,
          actorUserId: current.invitedByUserId,
          action: "invitation.accepted",
          target: current.email,
          changes: { invitationId: current.id, userId: user.id, roleKey: current.roleKey, alreadyConfirmed },
        },
      });

      return {
        ok: true,
        invitationId: current.id,
        tenantId: current.tenantId,
        roleKey: current.roleKey,
        subject: identity.subject,
        username: identity.username,
        email: current.email,
        fullName: current.fullName,
        alreadyConfirmed,
      };
    });
  }
}
