import { ForbiddenException } from '@nestjs/common';
import { prisma } from '@repo/db';
import { StaffService } from './staff.service';

jest.mock('@repo/db', () => ({
  prisma: {
    user: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    branch: {
      findFirst: jest.fn(),
    },
    role: {
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
  },
  encrypt: jest.fn((v: string) => `enc:${v}`),
  decrypt: jest.fn((v: string) => v),
}));

describe('StaffService Admin escalation & self-promotion guards (AUTHZ-04 & AUTHZ-09)', () => {
  const service = new StaffService(
    { sendStaffWelcomeEmail: jest.fn() } as never,
    { emit: jest.fn() } as never,
    {} as never,
    { generate: jest.fn(() => 'TempPass!123') } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.COGNITO_PROVISIONING_ENABLED;
  });

  it('AUTHZ-04: blocks a Manager from creating an Admin staff account even when COGNITO_PROVISIONING_ENABLED is off', async () => {
    (prisma.user.findFirst as jest.Mock)
      .mockResolvedValueOnce(null) // existingUser check
      .mockResolvedValueOnce(null); // assertAdminGrantAllowed -> caller is Manager, not Admin
    (prisma.branch.findFirst as jest.Mock).mockResolvedValue({
      id: 'branch-1',
    });
    (prisma.role.findFirst as jest.Mock).mockResolvedValue({
      id: 'sys-role-admin',
      name: 'Admin',
    });

    await expect(
      service.create(
        {
          email: 'new-admin@example.com',
          fullName: 'Probe Admin',
          roleId: 'sys-role-admin',
        } as never,
        'manager-id',
        'tenant-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('AUTHZ-09: blocks any user from changing their own role via update or updateRole', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({
      id: 'manager-id',
      tenantId: 'tenant-1',
      roleId: 'sys-role-manager',
      role: { name: 'Manager' },
    });
    (prisma.role.findFirst as jest.Mock).mockResolvedValue({
      id: 'sys-role-admin',
      name: 'Admin',
    });

    await expect(
      service.update(
        'manager-id',
        { roleId: 'sys-role-admin' } as never,
        'manager-id',
        'tenant-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.updateRole(
        'manager-id',
        { roleId: 'sys-role-admin' },
        'manager-id',
        'tenant-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('AUTHZ-09: blocks a Manager from promoting another user to Admin via update', async () => {
    (prisma.user.findFirst as jest.Mock)
      .mockResolvedValueOnce({
        id: 'carer-1',
        tenantId: 'tenant-1',
        roleId: 'sys-role-carer',
        role: { name: 'Carer' },
      })
      .mockResolvedValueOnce(null); // assertAdminGrantAllowed -> caller is not Admin
    (prisma.role.findFirst as jest.Mock).mockResolvedValue({
      id: 'sys-role-admin',
      name: 'Admin',
    });

    await expect(
      service.update(
        'carer-1',
        { roleId: 'sys-role-admin' } as never,
        'manager-id',
        'tenant-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
