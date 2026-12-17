import { UnauthorizedException } from '@nestjs/common';
import { prisma, type Prisma, type PrismaTransactionClient } from '@repo/db';
import { EMPTY_ROLE_PERMISSIONS, rolePermissionsSchema } from '@repo/schema';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { CognitoMfaAssuranceException } from './cognito-mfa.util';
import type { CognitoSettings } from './cognito-config';

export type CognitoEligibility = Pick<
  CognitoSettings,
  'pilotIds' | 'platformAdminEmails' | 'poolId' | 'managedUsersEnabled'
>;

export type IdentityDb = Pick<
  PrismaTransactionClient,
  'user' | 'cognitoRevocation'
>;

export const clearedCredentials = {
  sealedCredentials: null,
  previousRefreshHash: null,
  previousValidUntil: null,
};

export const cognitoUserSelection = {
  id: true,
  cognitoSub: true,
  authMode: true,
  cognitoProvisioning: {
    select: {
      poolId: true,
      email: true,
      providerUsername: true,
      accessRequested: true,
      verifiedAt: true,
    },
  },
  tenantId: true,
  email: true,
  fullName: true,
  isActive: true,
  deletedAt: true,
  lockedUntil: true,
  emailVerified: true,
  role: {
    select: { name: true, permissions: true, tenantId: true, deletedAt: true },
  },
  tenant: { select: { id: true, name: true, status: true, deletedAt: true } },
  branches: {
    orderBy: [{ isPrimary: 'desc' }, { branchId: 'asc' }],
    select: {
      branchId: true,
      branch: { select: { tenantId: true, status: true, deletedAt: true } },
    },
  },
} satisfies Prisma.UserSelect;

export type LinkedUser = Prisma.UserGetPayload<{
  select: typeof cognitoUserSelection;
}>;

export function findLinkedUsers(
  subject: string,
  db: Pick<PrismaTransactionClient, 'user'> = prisma,
) {
  return db.user.findMany({
    where: { cognitoSub: subject, deletedAt: null },
    select: cognitoUserSelection,
    orderBy: [{ tenantId: 'asc' }, { createdAt: 'asc' }],
  });
}

export async function findLinkedUser(
  subject: string,
  options?: { tenantId?: string | null; requireSuperAdmin?: boolean },
) {
  const users = await findLinkedUsers(subject);
  if (options?.requireSuperAdmin) {
    return (
      users.find((u) => u.tenantId === null && u.role.name === 'SuperAdmin') ??
      users[0] ??
      null
    );
  }
  if (options?.tenantId !== undefined) {
    return users.find((u) => u.tenantId === options.tenantId) ?? null;
  }
  return users.find((u) => u.tenantId !== null) ?? users[0] ?? null;
}

export function findSessionUser(
  db: IdentityDb,
  userId: string,
  tenantId: string | null,
  subject: string,
) {
  return db.user.findFirst({
    where: { id: userId, tenantId, cognitoSub: subject },
    select: cognitoUserSelection,
  });
}

export class CognitoDisabledIdentityException extends UnauthorizedException {
  constructor() {
    super('Local identity is unavailable.');
  }
}

export function resolveIdentity(
  user: LinkedUser | null,
  settings: CognitoEligibility,
  activeBranchId?: string | null,
  mfaVerified = false,
): AuthenticatedUser {
  const provisioned = user?.cognitoProvisioning;
  const isPlatformAdmin =
    user?.tenantId === null &&
    user.role.name === 'SuperAdmin' &&
    (settings.platformAdminEmails.has(user.email.toLowerCase()) ||
      settings.pilotIds.has(user.id));
  const eligible =
    isPlatformAdmin ||
    (user?.authMode === 'Cognito'
      ? settings.managedUsersEnabled &&
        provisioned?.poolId === settings.poolId &&
        provisioned.accessRequested &&
        provisioned.email === user.email &&
        Boolean(provisioned.providerUsername && provisioned.verifiedAt)
      : Boolean(user && settings.pilotIds.has(user.id)));
  if (!user || !eligible) {
    throw new UnauthorizedException('Local identity is unavailable.');
  }
  if (mfaVerified !== true) {
    throw new CognitoMfaAssuranceException();
  }
  if (
    !user.isActive ||
    user.deletedAt ||
    (user.lockedUntil && user.lockedUntil > new Date()) ||
    user.role.deletedAt ||
    (user.role.tenantId !== null && user.role.tenantId !== user.tenantId) ||
    (user.tenantId === null && user.role.name !== 'SuperAdmin') ||
    (user.tenantId !== null &&
      (user.role.name === 'SuperAdmin' ||
        !user.emailVerified ||
        !user.tenant ||
        user.tenant.deletedAt ||
        user.tenant.status !== 'Active'))
  ) {
    throw new CognitoDisabledIdentityException();
  }

  const branchIds = user.branches
    .filter(
      ({ branch }) =>
        branch.tenantId === user.tenantId &&
        branch.status === 'Active' &&
        !branch.deletedAt,
    )
    .map(({ branchId }) => branchId);
  if (
    (activeBranchId && !branchIds.includes(activeBranchId)) ||
    (user.branches.length > 0 && branchIds.length === 0)
  ) {
    throw new UnauthorizedException('Assigned branch is unavailable.');
  }
  const permissions = rolePermissionsSchema.safeParse(user.role.permissions);
  return {
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    roleName: user.role.name,
    tenantId: user.tenantId ?? undefined,
    mfaVerified,
    branchIds,
    activeBranchId: activeBranchId ?? branchIds[0],
    permissions: permissions.success
      ? permissions.data
      : EMPTY_ROLE_PERMISSIONS,
  };
}

export async function assertNotGloballyRevoked(
  db: IdentityDb,
  issuer: string,
  subject: string,
  authenticatedAt: Date,
) {
  const revocation = await db.cognitoRevocation.findUnique({
    where: { issuer_subject: { issuer, subject } },
  });
  if (revocation && authenticatedAt <= revocation.revokedBefore) {
    throw new UnauthorizedException('Cognito session revoked.');
  }
}

export async function recordGlobalRevocation(
  issuer: string,
  subject: string,
  revokedBefore: Date,
) {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO "CognitoRevocation" ("issuer", "subject", "revokedBefore")
      VALUES (${issuer}, ${subject}, ${revokedBefore})
      ON CONFLICT ("issuer", "subject") DO UPDATE SET "revokedBefore" =
        GREATEST("CognitoRevocation"."revokedBefore", EXCLUDED."revokedBefore")
    `;
    await tx.cognitoSession.updateMany({
      where: {
        issuer,
        subject,
        authenticatedAt: { lte: revokedBefore },
        revokedAt: null,
      },
      data: { ...clearedCredentials, revokedAt: new Date() },
    });
  });
}
