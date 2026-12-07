import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type { AccessClient } from '../auth-access/integration/access-client';
import { syncTenantStatusToAuthAccess } from './tenant-access-sync.util';

describe('syncTenantStatusToAuthAccess', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  let updateManySpy: jest.SpyInstance;

  beforeEach(() => {
    updateManySpy = jest
      .spyOn(prisma.cognitoSession, 'updateMany')
      .mockResolvedValue({ count: 1 });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function fakeAccess(setTenantStatusImpl?: jest.Mock) {
    const setTenantStatus =
      setTenantStatusImpl ??
      jest.fn().mockResolvedValue({ tenantId, enabled: true });
    const access = {
      enrollmentMode: jest.fn().mockReturnValue('dynamic'),
      setTenantStatus,
    } as unknown as AccessClient;
    return { access, setTenantStatus };
  }

  it('revokes Cognito sessions and disables central tenant on Suspended and Inactive', async () => {
    const { access, setTenantStatus } = fakeAccess();
    await syncTenantStatusToAuthAccess(access, tenantId, 'Suspended');
    expect(updateManySpy).toHaveBeenCalledWith({
      where: { tenantId, revokedAt: null },
      data: { revokedAt: expect.any(Date) as Date },
    });
    expect(setTenantStatus).toHaveBeenCalledWith(tenantId, false);

    updateManySpy.mockClear();
    setTenantStatus.mockClear();

    await syncTenantStatusToAuthAccess(access, tenantId, 'Inactive');
    expect(updateManySpy).toHaveBeenCalledTimes(1);
    expect(setTenantStatus).toHaveBeenCalledWith(tenantId, false);
  });

  it('re-enables central tenant on Active without revoking sessions and skips Pending', async () => {
    const { access, setTenantStatus } = fakeAccess();
    await syncTenantStatusToAuthAccess(access, tenantId, 'Active');
    expect(updateManySpy).not.toHaveBeenCalled();
    expect(setTenantStatus).toHaveBeenCalledWith(tenantId, true);

    setTenantStatus.mockClear();
    await syncTenantStatusToAuthAccess(access, tenantId, 'Pending');
    expect(setTenantStatus).not.toHaveBeenCalled();
  });

  it('ignores NotFoundException for non-enrolled legacy tenants and propagates outages', async () => {
    const { access: legacy } = fakeAccess(
      jest.fn().mockRejectedValue(new NotFoundException()),
    );
    await expect(
      syncTenantStatusToAuthAccess(legacy, tenantId, 'Suspended'),
    ).resolves.toBeUndefined();

    const { access: outage } = fakeAccess(
      jest.fn().mockRejectedValue(new ServiceUnavailableException()),
    );
    await expect(
      syncTenantStatusToAuthAccess(outage, tenantId, 'Suspended'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
