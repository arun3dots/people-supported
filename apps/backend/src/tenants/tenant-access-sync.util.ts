import { NotFoundException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type { TenantStatus } from '@repo/schema';
import type { AccessClient } from '../auth-access/integration/access-client';

export async function syncTenantStatusToAuthAccess(
  access: AccessClient | undefined,
  tenantId: string,
  status: TenantStatus,
): Promise<void> {
  if (status === 'Suspended' || status === 'Inactive') {
    await prisma.cognitoSession.updateMany({
      where: { tenantId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  if (!access?.enrollmentMode()) return;
  if (status !== 'Active' && status !== 'Suspended' && status !== 'Inactive') {
    return;
  }
  try {
    await access.setTenantStatus(tenantId, status === 'Active');
  } catch (error) {
    if (error instanceof NotFoundException) {
      return;
    }
    throw error;
  }
}
