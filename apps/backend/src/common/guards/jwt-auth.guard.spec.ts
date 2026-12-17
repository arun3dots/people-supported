import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { EMPTY_ROLE_PERMISSIONS } from '@repo/schema';
import {
  CognitoDisabledIdentityException,
  resolveIdentity,
  type CognitoEligibility,
  type LinkedUser,
} from '../../auth/cognito/cognito-identity';
import { JwtAuthGuard } from './jwt-auth.guard';
import type { AuthenticatedUser } from '../interfaces/request.interface';

describe('JwtAuthGuard & Cognito DB claim derivation (vuln-0024)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(AuthGuard('cognito-session').prototype, 'canActivate')
      .mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function buildContext(user?: Partial<AuthenticatedUser>) {
    const req = { user };
    return {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => ({}),
      }),
    } as unknown as ExecutionContext;
  }

  const eligibility: CognitoEligibility = {
    pilotIds: new Set(['carer-1']),
    platformAdminEmails: new Set(),
    poolId: 'pool-1',
    managedUsersEnabled: true,
  };

  function buildLinkedUser(overrides: Partial<LinkedUser> = {}): LinkedUser {
    return {
      id: 'carer-1',
      cognitoSub: 'sub-1',
      authMode: 'Cognito',
      cognitoProvisioning: {
        poolId: 'pool-1',
        email: 'carer@example.com',
        providerUsername: 'carer-1',
        accessRequested: true,
        verifiedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      tenantId: 'tenant-real',
      email: 'carer@example.com',
      fullName: 'Demo Carer',
      isActive: true,
      deletedAt: null,
      lockedUntil: null,
      emailVerified: true,
      role: {
        name: 'Carer',
        permissions: EMPTY_ROLE_PERMISSIONS,
        tenantId: 'tenant-real',
        deletedAt: null,
      },
      tenant: {
        id: 'tenant-real',
        name: 'Demo Tenant',
        status: 'Active',
        deletedAt: null,
      },
      branches: [
        {
          branchId: 'branch-1',
          branch: {
            tenantId: 'tenant-real',
            status: 'Active',
            deletedAt: null,
          },
        },
      ],
      ...overrides,
    };
  }

  it('activates only when cognito-session populates user.userId', async () => {
    const guard = new JwtAuthGuard();

    await expect(
      guard.canActivate(
        buildContext({
          userId: 'carer-1',
          email: 'carer@example.com',
          roleName: 'Carer',
          tenantId: 'tenant-real',
          mfaVerified: true,
        }),
      ),
    ).resolves.toBe(true);

    await expect(guard.canActivate(buildContext({}))).resolves.toBe(false);
    expect(() => guard.handleRequest(null, false)).toThrow(
      UnauthorizedException,
    );
  });

  it('derives roleName, tenantId, and validated permissions strictly from the live DB user', () => {
    const resolved = resolveIdentity(
      buildLinkedUser(),
      eligibility,
      'branch-1',
      true,
    );

    expect(resolved.roleName).toBe('Carer');
    expect(resolved.tenantId).toBe('tenant-real');
    expect(resolved.branchIds).toEqual(['branch-1']);
    expect(resolved.permissions).toEqual(EMPTY_ROLE_PERMISSIONS);
  });

  it('rejects Cognito sessions when the DB role is deleted or belongs to another tenant', () => {
    expect(() =>
      resolveIdentity(
        buildLinkedUser({
          role: {
            name: 'CustomRole',
            permissions: EMPTY_ROLE_PERMISSIONS,
            tenantId: 'tenant-real',
            deletedAt: new Date(),
          },
        }),
        eligibility,
        'branch-1',
        true,
      ),
    ).toThrow(CognitoDisabledIdentityException);

    expect(() =>
      resolveIdentity(
        buildLinkedUser({
          role: {
            name: 'Admin',
            permissions: EMPTY_ROLE_PERMISSIONS,
            tenantId: 'tenant-other',
            deletedAt: null,
          },
        }),
        eligibility,
        'branch-1',
        true,
      ),
    ).toThrow(CognitoDisabledIdentityException);
  });
});
