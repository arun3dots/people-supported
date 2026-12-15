import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { prisma, type PrismaTransactionClient } from '@repo/db';
import {
  supportedLivingAccessCatalog,
  type AccessRoleCreate,
} from '@repo/schema';
import { randomUUID } from 'node:crypto';
import type { AccessClient } from '../auth-access/integration/access-client';
import type { CognitoConfig } from '../auth/cognito/cognito-config';

export const DEFAULT_SUPPORTED_LIVING_TENANT_ROLES: AccessRoleCreate[] = [
  {
    key: 'admin',
    name: 'Admin',
    permissions: [...supportedLivingAccessCatalog],
  },
  {
    key: 'manager',
    name: 'Manager',
    permissions: [
      'riskAssessments.read',
      'riskAssessments.write',
      'riskAssessments.delete',
      'riskAssessments.approve',
    ],
  },
  {
    key: 'nurse',
    name: 'Nurse',
    permissions: ['riskAssessments.read', 'riskAssessments.write'],
  },
  {
    key: 'carer',
    name: 'Carer',
    permissions: ['riskAssessments.read', 'riskAssessments.write'],
  },
];

export interface TenantCognitoProvisionResult {
  provisioned: boolean;
  invited: boolean;
  subject?: string;
  phase: string;
  lastError?: string;
}

export function shouldUseCognitoTenantOnboarding(
  access?: AccessClient,
  cognito?: CognitoConfig,
): { poolId: string } | null {
  const settings = cognito?.settings;
  if (!settings?.managedUsersEnabled || !settings.poolId) {
    return null;
  }
  const mode = access?.enrollmentMode();
  if (
    !access?.delegatesProvisioning() ||
    (mode !== 'dynamic' && mode !== 'all')
  ) {
    return null;
  }
  return { poolId: settings.poolId };
}

export async function createTenantAdminProvisioningRecord(
  tx: PrismaTransactionClient,
  input: {
    userId: string;
    email: string;
    poolId: string;
    verificationDelivery?: 'NotSent' | 'Sent';
  },
) {
  await tx.cognitoProvisioning.create({
    data: {
      userId: input.userId,
      requestId: randomUUID(),
      email: input.email,
      poolId: input.poolId,
      accessRequested: true,
      phase: 'VerifyEmail',
      verificationDelivery: input.verificationDelivery ?? 'Sent',
      invitationDelivery: 'NotSent',
    },
  });
}

async function recordProvisioningError(userId: string, lastError: string) {
  await prisma.cognitoProvisioning.update({
    where: { userId },
    data: { lastError, lastActionAt: new Date() },
  });
}

export async function provisionTenantCognitoAdmin(
  access: AccessClient,
  poolId: string,
  input: { tenantId: string; userId: string },
): Promise<TenantCognitoProvisionResult> {
  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: {
      id: true,
      tenantId: true,
      email: true,
      fullName: true,
      authMode: true,
      deletedAt: true,
      cognitoSub: true,
      cognitoProvisioning: {
        select: {
          poolId: true,
          providerUsername: true,
          verifiedAt: true,
          phase: true,
        },
      },
    },
  });
  const current = user?.cognitoProvisioning;
  if (
    !user ||
    user.deletedAt ||
    user.authMode !== 'Cognito' ||
    user.tenantId !== input.tenantId ||
    current?.poolId !== poolId
  ) {
    throw new NotFoundException('Cognito tenant administrator is unavailable.');
  }

  try {
    await access.enrollTenant({
      tenantId: input.tenantId,
      roles: DEFAULT_SUPPORTED_LIVING_TENANT_ROLES,
      users: [],
    });
  } catch (error) {
    if (!(error instanceof ConflictException)) {
      await recordProvisioningError(user.id, 'ACCESS_ENROLLMENT_FAILED');
      return {
        provisioned: false,
        invited: false,
        phase: current.phase,
        lastError: 'ACCESS_ENROLLMENT_FAILED',
      };
    }
  }

  let identity: { username: string; subject: string };
  try {
    identity = await access.ensureDirectoryIdentity({
      tenantId: input.tenantId,
      productUserId: user.id,
      email: user.email,
      fullName: user.fullName,
      subject: user.cognitoSub,
      providerUsername: current.providerUsername,
    });
  } catch {
    await recordProvisioningError(user.id, 'IDENTITY_PROVISIONING_FAILED');
    return {
      provisioned: false,
      invited: false,
      phase: current.phase,
      lastError: 'IDENTITY_PROVISIONING_FAILED',
    };
  }

  try {
    await access.bootstrapTenantAdmin(input.tenantId, {
      subject: identity.subject,
      name: user.fullName,
      roleKey: 'admin',
    });
  } catch (error) {
    if (!(error instanceof ConflictException)) {
      await recordProvisioningError(user.id, 'ACCESS_ENROLLMENT_FAILED');
      return {
        provisioned: false,
        invited: false,
        phase: current.phase,
        lastError: 'ACCESS_ENROLLMENT_FAILED',
      };
    }
  }

  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        cognitoSub: identity.subject,
        emailVerified: true,
        verificationToken: null,
        isActive: true,
      },
    }),
    prisma.cognitoProvisioning.update({
      where: { userId: user.id },
      data: {
        providerUsername: identity.username,
        verifiedAt: current.verifiedAt ?? now,
        phase: 'Invite',
        lastError: null,
        lastActionAt: now,
      },
    }),
  ]);

  try {
    const opResult = await access.operateDirectory({
      tenantId: input.tenantId,
      productUserId: user.id,
      email: user.email,
      subject: identity.subject,
      providerUsername: identity.username,
      operation: 'invite',
    });
    const nextPhase = opResult?.alreadyConfirmed ? 'Activated' : 'Invited';
    await prisma.cognitoProvisioning.update({
      where: { userId: user.id },
      data: {
        phase: nextPhase,
        ...(opResult?.alreadyConfirmed ? { activatedAt: new Date() } : {}),
        invitationDelivery: 'Sent',
        lastError: null,
        lastActionAt: new Date(),
      },
    });
    return {
      provisioned: true,
      invited: true,
      subject: identity.subject,
      phase: nextPhase,
    };
  } catch {
    await prisma.cognitoProvisioning.update({
      where: { userId: user.id },
      data: {
        invitationDelivery: 'Failed',
        lastError: 'INVITATION_DELIVERY_FAILED',
        lastActionAt: new Date(),
      },
    });
    return {
      provisioned: true,
      invited: false,
      subject: identity.subject,
      phase: 'Invite',
      lastError: 'INVITATION_DELIVERY_FAILED',
    };
  }
}

function findCognitoTenantAdmin(tenantId: string) {
  return prisma.user.findFirst({
    where: {
      tenantId,
      authMode: 'Cognito',
      deletedAt: null,
      role: { name: 'Admin' },
      cognitoProvisioning: { isNot: null },
    },
    select: {
      id: true,
      email: true,
      emailVerified: true,
      verificationToken: true,
      tenant: { select: { status: true } },
      cognitoProvisioning: {
        select: { phase: true, verifiedAt: true, invitationDelivery: true },
      },
    },
  });
}

export async function provisionTenantCognitoByTenantId(
  access: AccessClient | undefined,
  cognito: CognitoConfig | undefined,
  tenantId: string,
) {
  const target = shouldUseCognitoTenantOnboarding(access, cognito);
  if (!target || !access) {
    throw new BadRequestException('Cognito tenant onboarding is not enabled.');
  }
  const admin = await findCognitoTenantAdmin(tenantId);
  if (!admin) {
    throw new NotFoundException('Cognito tenant administrator is unavailable.');
  }
  const needsVerificationUpdate =
    admin.tenant?.status === 'Pending' ||
    !admin.emailVerified ||
    admin.verificationToken !== null ||
    admin.cognitoProvisioning?.phase === 'VerifyEmail';
  if (needsVerificationUpdate) {
    const now = new Date();
    await prisma.$transaction([
      ...(admin.tenant?.status === 'Pending'
        ? [
            prisma.tenant.update({
              where: { id: tenantId },
              data: { status: 'Active' },
            }),
          ]
        : []),
      prisma.user.update({
        where: { id: admin.id },
        data: { emailVerified: true, verificationToken: null },
      }),
      prisma.cognitoProvisioning.update({
        where: { userId: admin.id },
        data: {
          verifiedAt: admin.cognitoProvisioning?.verifiedAt ?? now,
          ...(admin.cognitoProvisioning?.phase === 'VerifyEmail'
            ? { phase: 'ProvisionIdentity' }
            : {}),
        },
      }),
    ]);
  }
  const result = await provisionTenantCognitoAdmin(access, target.poolId, {
    tenantId,
    userId: admin.id,
  });
  return { tenantId, userId: admin.id, email: admin.email, ...result };
}

export async function provisionPendingTenantAdminAfterPayment(
  access: AccessClient | undefined,
  cognito: CognitoConfig | undefined,
  tenantId: string,
) {
  if (!shouldUseCognitoTenantOnboarding(access, cognito)) {
    return null;
  }
  const admin = await findCognitoTenantAdmin(tenantId);
  const phase = admin?.cognitoProvisioning?.phase;
  if (!admin || !phase || phase === 'Invited' || phase === 'Activated') {
    return null;
  }
  return provisionTenantCognitoByTenantId(access, cognito, tenantId);
}
