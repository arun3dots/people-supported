import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { prisma } from '@repo/db';
import type {
  UserOrganizationDTO,
  UserOrganizationsResponseDTO,
} from '@repo/schema';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import type { AccessClient } from '../../auth-access/integration/access-client';
import type { CognitoAppKey, CognitoSettings } from './cognito-config';
import {
  assertNotGloballyRevoked,
  cognitoUserSelection,
  findLinkedUsers,
  resolveIdentity,
  type LinkedUser,
} from './cognito-identity';
import {
  lockCognitoSession,
  parseVerifiedCredentials,
  signCognitoAccessToken,
} from './cognito-credentials.util';

async function ensurePlatformSuperAdmin(
  settings: CognitoSettings,
  identity: {
    subject: string;
    email?: string;
    emailVerified?: boolean;
  },
): Promise<LinkedUser | null> {
  const email = identity.email?.trim().toLowerCase();
  if (
    identity.emailVerified !== true ||
    !email ||
    !settings.platformAdminEmails.has(email)
  ) {
    return null;
  }
  const existing = await prisma.user.findFirst({
    where: {
      tenantId: null,
      deletedAt: null,
      email: { equals: email, mode: 'insensitive' },
    },
    select: cognitoUserSelection,
  });
  if (existing) {
    if (existing.role.name !== 'SuperAdmin') {
      return null;
    }
    if (existing.cognitoSub && existing.cognitoSub !== identity.subject) {
      return null;
    }
    if (
      existing.cognitoSub === identity.subject &&
      existing.authMode === 'Cognito' &&
      existing.emailVerified
    ) {
      return existing;
    }
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        cognitoSub: identity.subject,
        authMode: 'Cognito',
        emailVerified: true,
        passwordHash: null,
      },
      select: cognitoUserSelection,
    });
  }
  const role = await prisma.role.findFirst({
    where: {
      tenantId: null,
      deletedAt: null,
      name: 'SuperAdmin',
    },
    select: { id: true },
  });
  if (!role) {
    throw new UnauthorizedException('SuperAdmin role is unavailable.');
  }
  return prisma.user.create({
    data: {
      tenantId: null,
      roleId: role.id,
      email,
      fullName: email.split('@')[0] || 'Platform Admin',
      cognitoSub: identity.subject,
      authMode: 'Cognito',
      isActive: true,
      emailVerified: true,
      mfaEnabled: true,
    },
    select: cognitoUserSelection,
  });
}

async function syncPlatformSuperAdmin(
  linked: LinkedUser,
  settings: CognitoSettings,
  identity: {
    email?: string;
    emailVerified?: boolean;
  },
): Promise<LinkedUser> {
  const email = identity.email?.trim().toLowerCase();
  if (
    identity.emailVerified !== true ||
    !email ||
    !settings.platformAdminEmails.has(email)
  ) {
    return linked;
  }
  if (
    linked.email.toLowerCase() === email &&
    linked.authMode === 'Cognito' &&
    linked.emailVerified
  ) {
    return linked;
  }
  const conflict = await prisma.user.findFirst({
    where: {
      tenantId: null,
      id: { not: linked.id },
      email: { equals: email, mode: 'insensitive' },
    },
    select: { id: true },
  });
  if (conflict) {
    return linked;
  }
  return prisma.user.update({
    where: { id: linked.id },
    data: {
      email,
      authMode: 'Cognito',
      emailVerified: true,
      passwordHash: null,
    },
    select: cognitoUserSelection,
  });
}

export async function resolveLoginCandidate(
  candidates: LinkedUser[],
  settings: CognitoSettings,
  identity: {
    subject: string;
    authenticatedAt: Date;
    mfaVerified: boolean;
    email?: string;
    emailVerified?: boolean;
  },
  options: { app: CognitoAppKey; requireSuperAdmin?: boolean },
  access?: AccessClient,
): Promise<{ linked: LinkedUser; user: AuthenticatedUser }> {
  await assertNotGloballyRevoked(
    prisma,
    settings.issuer,
    identity.subject,
    identity.authenticatedAt,
  );
  if (options.requireSuperAdmin || options.app === 'superadmin') {
    let linked: LinkedUser | null | undefined = candidates.find(
      (c) => c.tenantId === null && c.role.name === 'SuperAdmin',
    );
    if (linked) {
      linked = await syncPlatformSuperAdmin(linked, settings, identity);
    } else {
      linked = await ensurePlatformSuperAdmin(settings, identity);
    }
    linked ??= candidates[0];
    if (!linked) {
      resolveIdentity(null, settings, undefined, identity.mfaVerified);
    }
    const user = resolveIdentity(
      linked,
      settings,
      undefined,
      identity.mfaVerified,
    );
    if (user.roleName !== 'SuperAdmin' || user.tenantId !== undefined) {
      throw new ForbiddenException('SuperAdmin access required.');
    }
    return { linked, user };
  }
  if (candidates.length === 0) {
    resolveIdentity(null, settings, undefined, identity.mfaVerified);
  }

  const orgCandidates = candidates.filter((c) => c.tenantId !== null);
  const pool = orgCandidates.length > 0 ? orgCandidates : candidates;
  let firstError: unknown;
  for (const candidate of pool) {
    try {
      const user = resolveIdentity(
        candidate,
        settings,
        undefined,
        identity.mfaVerified,
      );
      await access?.check(user, { ...identity, issuer: settings.issuer });
      return { linked: candidate, user };
    } catch (error) {
      firstError ??= error;
    }
  }
  throw firstError;
}

export async function listCognitoOrganizations(
  sessionId: string,
  userId: string,
  settings: CognitoSettings,
  expectedApp?: CognitoAppKey,
  access?: AccessClient,
): Promise<UserOrganizationsResponseDTO> {
  const session = await prisma.cognitoSession.findUnique({
    where: { id: sessionId, userId, issuer: settings.issuer },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    throw new UnauthorizedException('Cognito session is unavailable.');
  }
  const creds = parseVerifiedCredentials(session, expectedApp);
  await assertNotGloballyRevoked(
    prisma,
    session.issuer,
    session.subject,
    session.authenticatedAt,
  );

  const candidates = await findLinkedUsers(session.subject);
  const organizations: UserOrganizationDTO[] = [];
  for (const candidate of candidates) {
    if (!candidate.tenantId || !candidate.tenant) continue;
    try {
      const resolved = resolveIdentity(
        candidate,
        settings,
        undefined,
        creds.mfaVerified,
      );
      await access?.check(resolved, session);
      organizations.push({
        tenantId: candidate.tenantId,
        tenantName: candidate.tenant.name,
        roleName: resolved.roleName,
        userId: resolved.userId,
        active: session.tenantId === candidate.tenantId,
      });
    } catch {
      // Omit organizations where the user's membership is disabled or unverified
    }
  }
  return {
    currentTenantId: session.tenantId ?? null,
    organizations,
  };
}

export async function switchCognitoOrganization(
  sessionId: string,
  userId: string,
  targetTenantId: string,
  settings: CognitoSettings,
  jwt: JwtService,
  expectedApp?: CognitoAppKey,
  access?: AccessClient,
) {
  const result = await prisma.$transaction(async (tx) => {
    const session = await lockCognitoSession(tx, sessionId, settings.issuer);
    if (session.userId !== userId) throw new UnauthorizedException();
    if (session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Cognito session is unavailable.');
    }
    const creds = parseVerifiedCredentials(session, expectedApp);
    if (creds.app === 'superadmin') {
      throw new ForbiddenException(
        'Organization switching is unavailable in SuperAdmin.',
      );
    }
    await assertNotGloballyRevoked(
      tx,
      session.issuer,
      session.subject,
      session.authenticatedAt,
    );

    const target = await tx.user.findFirst({
      where: {
        cognitoSub: session.subject,
        tenantId: targetTenantId,
        deletedAt: null,
      },
      select: cognitoUserSelection,
    });
    const resolved = resolveIdentity(
      target,
      settings,
      undefined,
      creds.mfaVerified,
    );
    await access?.check(resolved, session);

    const updated = await tx.cognitoSession.update({
      where: { id: sessionId, userId },
      data: {
        userId: resolved.userId,
        tenantId: targetTenantId,
        activeBranchId: resolved.activeBranchId ?? null,
      },
    });
    return { updated, resolved, app: creds.app };
  });

  return {
    accessToken: await signCognitoAccessToken(
      jwt,
      settings.privateKey,
      result.updated,
      result.resolved,
      result.app,
    ),
    tenantId: targetTenantId,
    activeBranchId: result.resolved.activeBranchId ?? null,
  };
}
