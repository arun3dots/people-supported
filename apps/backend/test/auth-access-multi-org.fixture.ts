import { AuthAccessSdk } from '@repo/auth-access-sdk';
import { prisma } from '@repo/db';
import {
  EMPTY_ROLE_PERMISSIONS,
  supportedLivingAccessCatalog,
} from '@repo/schema';
import { randomUUID } from 'node:crypto';
import { productKey } from './auth-access-db.fixture';

export interface MultiOrgSeedIds {
  org1Id: string;
  org2Id: string;
  org1AdminSub: string;
  org2AdminSub: string;
  org1AdminId: string;
  org2AdminId: string;
  org1CarerRoleId: string;
  org2ManagerRoleId: string;
  org1BranchId: string;
  org2BranchId: string;
}

export function createAccessSdk(
  origin: string,
  product: string,
  token: string,
) {
  return new AuthAccessSdk({
    origin,
    token,
    product,
    mode: 'dynamic',
    tenants: new Set(),
    provisioningDelegated: true,
    oauthDelegated: product === productKey,
    autoSyncProduct: false,
    tenantCacheTtlMs: 30_000,
  });
}

export async function seedMultiOrgFixture(
  accessOrigin: string,
  serviceToken: string,
): Promise<MultiOrgSeedIds> {
  const ids: MultiOrgSeedIds = {
    org1Id: randomUUID(),
    org2Id: randomUUID(),
    org1AdminSub: randomUUID(),
    org2AdminSub: randomUUID(),
    org1AdminId: randomUUID(),
    org2AdminId: randomUUID(),
    org1CarerRoleId: randomUUID(),
    org2ManagerRoleId: randomUUID(),
    org1BranchId: randomUUID(),
    org2BranchId: randomUUID(),
  };

  const orgAdminRoleId = randomUUID();
  await prisma.tenant.createMany({
    data: [
      {
        id: ids.org1Id,
        name: 'Oakwood Care Org',
        subdomain: `org1-${randomUUID().slice(0, 8)}`,
        status: 'Active',
      },
      {
        id: ids.org2Id,
        name: 'Maple House Org',
        subdomain: `org2-${randomUUID().slice(0, 8)}`,
        status: 'Active',
      },
    ],
  });
  await prisma.branch.createMany({
    data: [
      { id: ids.org1BranchId, tenantId: ids.org1Id, name: 'Oakwood Main' },
      { id: ids.org2BranchId, tenantId: ids.org2Id, name: 'Maple Main' },
    ],
  });
  await prisma.role.createMany({
    data: [
      {
        id: orgAdminRoleId,
        name: 'Admin',
        isSystem: true,
        permissions: EMPTY_ROLE_PERMISSIONS,
      },
      {
        id: ids.org1CarerRoleId,
        name: 'Carer',
        isSystem: true,
        permissions: EMPTY_ROLE_PERMISSIONS,
      },
      {
        id: ids.org2ManagerRoleId,
        name: 'Manager',
        isSystem: true,
        permissions: EMPTY_ROLE_PERMISSIONS,
      },
    ],
  });
  await prisma.user.createMany({
    data: [
      {
        id: ids.org1AdminId,
        tenantId: ids.org1Id,
        cognitoSub: ids.org1AdminSub,
        roleId: orgAdminRoleId,
        email: `org1-admin-${randomUUID().slice(0, 6)}@example.invalid`,
        fullName: 'Org 1 Admin',
        passwordHash: 'fixture-password',
        emailVerified: true,
        isActive: true,
      },
      {
        id: ids.org2AdminId,
        tenantId: ids.org2Id,
        cognitoSub: ids.org2AdminSub,
        roleId: orgAdminRoleId,
        email: `org2-admin-${randomUUID().slice(0, 6)}@example.invalid`,
        fullName: 'Org 2 Admin',
        passwordHash: 'fixture-password',
        emailVerified: true,
        isActive: true,
      },
    ],
  });

  process.env.COGNITO_PILOT_USER_IDS = `${ids.org1AdminId},${ids.org2AdminId}`;
  const slSdk = createAccessSdk(accessOrigin, productKey, serviceToken);
  await slSdk.syncProduct({ permissions: [...supportedLivingAccessCatalog] });
  const roles = [
    {
      key: 'admin',
      name: 'Admin',
      permissions: [...supportedLivingAccessCatalog],
    },
    {
      key: 'manager',
      name: 'Manager',
      permissions: ['riskAssessments.read', 'riskAssessments.approve'],
    },
    { key: 'carer', name: 'Carer', permissions: ['riskAssessments.read'] },
  ];
  for (const [tenantId, subject, name] of [
    [ids.org1Id, ids.org1AdminSub, 'Org 1 Admin'],
    [ids.org2Id, ids.org2AdminSub, 'Org 2 Admin'],
  ] as const) {
    await slSdk.enrollTenant({
      tenantId,
      roles,
      users: [{ subject, name, roleKey: 'admin', canManage: true }],
    });
  }

  return ids;
}
