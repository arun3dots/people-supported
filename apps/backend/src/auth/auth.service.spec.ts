import { UnauthorizedException } from '@nestjs/common';
import { prisma } from '@repo/db';
import { AuthService } from './auth.service';

jest.mock('@repo/db', () => ({
  prisma: {
    tenant: { findFirst: jest.fn() },
    user: { findFirst: jest.fn() },
    payment: { findFirst: jest.fn() },
  },
}));

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService();
  });

  it('rejects unauthenticated callers', async () => {
    await expect(service.getMe({} as never)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('returns live SuperAdmin profile without legacy MFA flags', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({
      id: 'sa-1',
      isActive: true,
      lockedUntil: null,
      profile: { profilePhotoUrl: null },
      role: { name: 'SuperAdmin', permissions: null, deletedAt: null },
    });

    const result = await service.getMe({
      userId: 'sa-1',
      email: 'admin@platform.com',
      roleName: 'SuperAdmin',
      mfaVerified: true,
    });

    expect(result.roleName).toBe('SuperAdmin');
    expect(result.mfaVerified).toBe(true);
    expect(result.mfaSetupRequired).toBe(false);
    expect(result.subscriptionStatus).toBe('active');
  });

  it('returns live tenant user profile with subscription status', async () => {
    (prisma.tenant.findFirst as jest.Mock).mockResolvedValue({
      status: 'Active',
      subscriptionStatus: 'active',
      name: 'Acme Care',
      primaryContactName: 'Alice',
    });
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({
      isActive: true,
      lockedUntil: null,
      emailVerified: true,
      profile: { profilePhotoUrl: 'avatar.png' },
      role: { name: 'Admin', permissions: null, deletedAt: null },
      branches: [{ branchId: 'branch-1' }],
    });

    const result = await service.getMe({
      userId: 'user-1',
      email: 'alice@acme.test',
      roleName: 'Admin',
      tenantId: 'tenant-1',
      activeBranchId: 'stale-branch',
      mfaVerified: true,
    });

    expect(result.organizationName).toBe('Acme Care');
    expect(result.branchIds).toEqual(['branch-1']);
    expect(result.activeBranchId).toBe('branch-1');
    expect(result.avatarUrl).toBe('avatar.png');
    expect(result.mfaVerified).toBe(true);
  });
});
