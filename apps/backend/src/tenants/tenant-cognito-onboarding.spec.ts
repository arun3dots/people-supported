import { ConflictException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type { AccessClient } from '../auth-access/integration/access-client';
import type { CognitoConfig } from '../auth/cognito/cognito-config';
import {
  DEFAULT_SUPPORTED_LIVING_TENANT_ROLES,
  provisionPendingTenantAdminAfterPayment,
  provisionTenantCognitoAdmin,
  shouldUseCognitoTenantOnboarding,
} from './tenant-cognito-onboarding.util';

describe('tenant Cognito onboarding helper', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const poolId = 'eu-north-1_Fixture';
  const subject = '33333333-3333-4333-8333-333333333333';

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockAccess(overrides?: Partial<AccessClient>): AccessClient {
    return {
      enrollmentMode: jest.fn().mockReturnValue('dynamic'),
      delegatesProvisioning: jest.fn().mockReturnValue(true),
      enrollTenant: jest.fn().mockResolvedValue({
        product: 'supported-living',
        tenantId,
        enabled: true,
        rolesCount: 4,
        membersCount: 0,
      }),
      ensureDirectoryIdentity: jest.fn().mockResolvedValue({
        username: 'admin@tenant.example',
        subject,
      }),
      bootstrapTenantAdmin: jest.fn().mockResolvedValue({
        ok: true,
        userId: '44444444-4444-4444-8444-444444444444',
      }),
      operateDirectory: jest.fn().mockResolvedValue({ ok: true }),
      ...overrides,
    } as unknown as AccessClient;
  }

  function mockCognito(managedUsersEnabled = true): CognitoConfig {
    return {
      settings: { managedUsersEnabled, poolId },
    } as unknown as CognitoConfig;
  }

  it('enables Cognito tenant onboarding only for delegated dynamic or all mode', () => {
    expect(
      shouldUseCognitoTenantOnboarding(mockAccess(), mockCognito()),
    ).toEqual({
      poolId,
    });
    expect(
      shouldUseCognitoTenantOnboarding(
        mockAccess({ enrollmentMode: jest.fn().mockReturnValue('all') }),
        mockCognito(),
      ),
    ).toEqual({ poolId });
    expect(
      shouldUseCognitoTenantOnboarding(
        mockAccess({ enrollmentMode: jest.fn().mockReturnValue('allowlist') }),
        mockCognito(),
      ),
    ).toBeNull();
    expect(
      shouldUseCognitoTenantOnboarding(
        mockAccess({ delegatesProvisioning: jest.fn().mockReturnValue(false) }),
        mockCognito(),
      ),
    ).toBeNull();
    expect(
      shouldUseCognitoTenantOnboarding(mockAccess(), mockCognito(false)),
    ).toBeNull();
  });

  it('enrolls tenant, bootstraps admin, links local record, and sends invite', async () => {
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: userId,
      tenantId,
      email: 'admin@tenant.example',
      fullName: 'Tenant Admin',
      authMode: 'Cognito',
      deletedAt: null,
      cognitoSub: null,
      cognitoProvisioning: {
        poolId,
        providerUsername: null,
        verifiedAt: new Date(),
        phase: 'ProvisionIdentity',
      },
    } as never);
    jest.spyOn(prisma.user, 'update').mockResolvedValue({} as never);
    const updateProv = jest
      .spyOn(prisma.cognitoProvisioning, 'update')
      .mockResolvedValue({} as never);
    jest.spyOn(prisma, '$transaction').mockResolvedValue([] as never);

    const enrollTenant = jest.fn().mockResolvedValue({
      product: 'supported-living',
      tenantId,
      enabled: true,
      rolesCount: 4,
      membersCount: 0,
    });
    const bootstrapTenantAdmin = jest.fn().mockResolvedValue({
      ok: true,
      userId: '44444444-4444-4444-8444-444444444444',
    });
    const access = mockAccess({ enrollTenant, bootstrapTenantAdmin });
    const result = await provisionTenantCognitoAdmin(access, poolId, {
      tenantId,
      userId,
    });

    expect(enrollTenant).toHaveBeenCalledWith({
      tenantId,
      roles: DEFAULT_SUPPORTED_LIVING_TENANT_ROLES,
      users: [],
    });
    expect(bootstrapTenantAdmin).toHaveBeenCalledWith(tenantId, {
      subject,
      name: 'Tenant Admin',
      roleKey: 'admin',
    });
    expect(updateProv).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          phase: 'Invited',
          invitationDelivery: 'Sent',
          lastError: null,
        }) as unknown,
      }),
    );
    expect(result).toEqual({
      provisioned: true,
      invited: true,
      subject,
      phase: 'Invited',
    });
  });

  it('is idempotent on conflict and records INVITATION_DELIVERY_FAILED if invite throws', async () => {
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: userId,
      tenantId,
      email: 'admin@tenant.example',
      fullName: 'Tenant Admin',
      authMode: 'Cognito',
      deletedAt: null,
      cognitoSub: subject,
      cognitoProvisioning: {
        poolId,
        providerUsername: 'admin@tenant.example',
        verifiedAt: new Date(),
        phase: 'Invite',
      },
    } as never);
    jest.spyOn(prisma.user, 'update').mockResolvedValue({} as never);
    const updateProv = jest
      .spyOn(prisma.cognitoProvisioning, 'update')
      .mockResolvedValue({} as never);
    jest.spyOn(prisma, '$transaction').mockResolvedValue([] as never);

    const access = mockAccess({
      enrollTenant: jest.fn().mockRejectedValue(new ConflictException()),
      bootstrapTenantAdmin: jest
        .fn()
        .mockRejectedValue(new ConflictException()),
      operateDirectory: jest.fn().mockRejectedValue(new Error('SES failure')),
    });
    const result = await provisionTenantCognitoAdmin(access, poolId, {
      tenantId,
      userId,
    });

    expect(updateProv).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          invitationDelivery: 'Failed',
          lastError: 'INVITATION_DELIVERY_FAILED',
        }) as unknown,
      }),
    );
    expect(result).toEqual({
      provisioned: true,
      invited: false,
      subject,
      phase: 'Invite',
      lastError: 'INVITATION_DELIVERY_FAILED',
    });
  });

  it('provisions pending Cognito admin after payment even when tenant is already Active', async () => {
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValue({
      id: userId,
      email: 'admin@tenant.example',
      emailVerified: false,
      verificationToken: 'verify-tok-1',
      tenant: { status: 'Active' },
      cognitoProvisioning: {
        phase: 'VerifyEmail',
        verifiedAt: null,
        invitationDelivery: 'NotSent',
      },
    } as never);
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: userId,
      tenantId,
      email: 'admin@tenant.example',
      fullName: 'Tenant Admin',
      authMode: 'Cognito',
      deletedAt: null,
      cognitoSub: null,
      cognitoProvisioning: {
        poolId,
        providerUsername: null,
        verifiedAt: new Date(),
        phase: 'ProvisionIdentity',
      },
    } as never);
    const updateUser = jest
      .spyOn(prisma.user, 'update')
      .mockResolvedValue({} as never);
    jest
      .spyOn(prisma.cognitoProvisioning, 'update')
      .mockResolvedValue({} as never);
    jest.spyOn(prisma, '$transaction').mockResolvedValue([] as never);

    const result = await provisionPendingTenantAdminAfterPayment(
      mockAccess(),
      mockCognito(),
      tenantId,
    );

    expect(updateUser).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          emailVerified: true,
          verificationToken: null,
        }) as unknown,
      }),
    );
    expect(result).toMatchObject({
      tenantId,
      userId,
      provisioned: true,
      invited: true,
      phase: 'Invited',
    });
  });

  it('returns null after payment when admin is already Invited/Activated or Cognito onboarding is disabled', async () => {
    const findFirst = jest.spyOn(prisma.user, 'findFirst').mockResolvedValue({
      id: userId,
      email: 'admin@tenant.example',
      emailVerified: true,
      verificationToken: null,
      tenant: { status: 'Active' },
      cognitoProvisioning: {
        phase: 'Invited',
        verifiedAt: new Date(),
        invitationDelivery: 'Sent',
      },
    } as never);

    expect(
      await provisionPendingTenantAdminAfterPayment(
        mockAccess(),
        mockCognito(),
        tenantId,
      ),
    ).toBeNull();

    expect(
      await provisionPendingTenantAdminAfterPayment(
        mockAccess(),
        mockCognito(false),
        tenantId,
      ),
    ).toBeNull();
    expect(findFirst).toHaveBeenCalledTimes(1);
  });

  it('includes rota.* permissions on default supported-living tenant roles', () => {
    const byKey = Object.fromEntries(
      DEFAULT_SUPPORTED_LIVING_TENANT_ROLES.map((r) => [r.key, r.permissions]),
    );
    expect(byKey.admin).toEqual(
      expect.arrayContaining([
        'rota.read',
        'rota.write',
        'rota.publish',
        'rota.delete',
        'rota.overrideCompliance',
        'rota.manageRequests',
        'rota.manageAgency',
        'rota.managePolicy',
      ]),
    );
    expect(byKey.manager).toEqual(
      expect.arrayContaining([
        'rota.read',
        'rota.write',
        'rota.publish',
        'rota.delete',
        'rota.overrideCompliance',
        'rota.manageRequests',
        'rota.manageAgency',
      ]),
    );
    expect(byKey.manager).not.toContain('rota.managePolicy');
    expect(byKey.nurse).toContain('rota.read');
    expect(byKey.carer).toContain('rota.read');
  });
});
