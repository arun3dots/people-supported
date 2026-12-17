import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { EMPTY_ROLE_PERMISSIONS } from '@repo/schema';
import { prisma } from '@repo/db';
import { JwtAuthGuard } from './jwt-auth.guard';
import type { AuthenticatedUser } from '../interfaces/request.interface';

jest.mock('@repo/db', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
    },
  },
}));

describe('JwtAuthGuard DB claim re-derivation (vuln-0024)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(AuthGuard(['cognito-session', 'jwt']).prototype, 'canActivate')
      .mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function buildContext(user: AuthenticatedUser, url = '/api/residents') {
    const req = { user, url, headers: {} };
    return {
      req,
      ctx: {
        switchToHttp: () => ({
          getRequest: () => req,
          getResponse: () => ({}),
        }),
      } as unknown as ExecutionContext,
    };
  }

  it('overwrites forged SuperAdmin roleName, tenantId, and permissions from the live DB user', async () => {
    const guard = new JwtAuthGuard();
    const forgedPermissions = {
      ...EMPTY_ROLE_PERMISSIONS,
      residents: { read: true, write: true, delete: true },
    };

    const { req, ctx } = buildContext({
      userId: 'carer-1',
      email: 'forged@platform.com',
      roleName: 'SuperAdmin',
      tenantId: undefined,
      mfaVerified: false,
      permissions: forgedPermissions,
    });

    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      authMode: 'Legacy',
      isActive: true,
      deletedAt: null,
      emailVerified: true,
      mfaEnabled: false,
      tenantId: 'tenant-real',
      role: {
        name: 'Carer',
        deletedAt: null,
        permissions: EMPTY_ROLE_PERMISSIONS,
      },
      tenant: { enforceMfaForAllStaff: false },
    });

    const allowed = await guard.canActivate(ctx);

    expect(allowed).toBe(true);
    expect(req.user.roleName).toBe('Carer');
    expect(req.user.tenantId).toBe('tenant-real');
    expect(req.user.permissions).toEqual(EMPTY_ROLE_PERMISSIONS);
  });

  it('rejects requests when the users DB role has been deleted or is missing', async () => {
    const guard = new JwtAuthGuard();
    const { ctx } = buildContext({
      userId: 'user-1',
      email: 'user@example.com',
      roleName: 'Admin',
      tenantId: 'tenant-1',
      mfaVerified: true,
    });

    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      authMode: 'Legacy',
      isActive: true,
      deletedAt: null,
      emailVerified: true,
      mfaEnabled: false,
      tenantId: 'tenant-1',
      role: {
        name: 'CustomRole',
        deletedAt: new Date(),
        permissions: EMPTY_ROLE_PERMISSIONS,
      },
      tenant: { enforceMfaForAllStaff: false },
    });

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });
});
