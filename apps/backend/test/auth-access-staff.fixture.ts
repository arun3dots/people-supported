import { ServiceUnavailableException } from '@nestjs/common';
import { createAuthAccessSdkFromEnv } from '@repo/auth-access-sdk';
import { prisma } from '@repo/db';
import { accessConsoleSchema, managedAccountStatusSchema } from '@repo/schema';
import { randomUUID } from 'node:crypto';
import type request from 'supertest';
import { AccessClient } from '../src/auth-access/integration/access-client';
import {
  memberSubject,
  newStaffRoleId,
  queryAccessFixture,
  secondProduct,
  secondToken,
} from './auth-access-db.fixture';
import { primaryBranchId, tenantId } from './cognito-db.fixture';
import type { startMockCognitoIdp } from './mock-cognito-idp.fixture';

type MockIdp = Awaited<ReturnType<typeof startMockCognitoIdp>>;

export async function verifyStaffEnrollment(
  api: ReturnType<typeof request>,
  cookie: string,
  memberCookie: string,
  webOrigin: string,
  mockIdp: MockIdp,
  mockSend: jest.Mock,
  mail: jest.Mock,
) {
  const email = 'new-staff@example.invalid';
  const conflictEmail = 'conflict-staff@example.invalid';
  const longName = `New Staff ${'A'.repeat(120)}`;
  const account = {
    requestId: randomUUID(),
    email,
    fullName: longName,
    roleId: newStaffRoleId,
    branchId: primaryBranchId,
  };
  mockIdp.setSubjectOverride(conflictEmail, memberSubject);

  const staffRoute = '/api/managed-staff/accounts';
  await api
    .post(staffRoute)
    .set('Cookie', memberCookie)
    .set('Origin', webOrigin)
    .send(account)
    .expect(403);
  expect(await prisma.user.count({ where: { email } })).toBe(0);
  expect(
    (
      await queryAccessFixture(`SELECT count(*) FROM "AccessStaffEnrollment"`)
    ).stdout.trim(),
  ).toBe('0');

  const create = (payload = account) =>
    api
      .post(staffRoute)
      .set('Cookie', cookie)
      .set('Origin', webOrigin)
      .send(payload)
      .expect(201);
  const reserveFail = jest
    .spyOn(AccessClient.prototype, 'reserveStaff')
    .mockRejectedValueOnce(new ServiceUnavailableException());
  let reservedId: string;
  try {
    await api
      .post(staffRoute)
      .set('Cookie', cookie)
      .set('Origin', webOrigin)
      .send(account)
      .expect(503);
    const failed = await prisma.cognitoProvisioning.findUniqueOrThrow({
      where: { requestId: account.requestId },
    });
    reservedId = failed.userId;
    expect(failed).toMatchObject({
      phase: 'VerifyEmail',
      verificationDelivery: 'NotSent',
      lastError: 'ACCESS_ENROLLMENT_FAILED',
    });
    expect(mail).not.toHaveBeenCalled();
    expect(
      (
        await queryAccessFixture(
          `SELECT count(*) FROM "AccessStaffEnrollment" WHERE "productUserId" = '${reservedId}'`,
        )
      ).stdout.trim(),
    ).toBe('0');
  } finally {
    reserveFail.mockRestore();
  }
  const output = await create();
  const staff = managedAccountStatusSchema.parse(output.body);
  expect(staff).toMatchObject({
    userId: reservedId,
    phase: 'VerifyEmail',
    verificationDelivery: 'Sent',
    lastError: null,
  });
  expect(
    (
      await queryAccessFixture(
        `SELECT "subject" IS NULL FROM "AccessStaffEnrollment" WHERE "productUserId" = '${staff.userId}'`,
      )
    ).stdout.trim(),
  ).toBe('t');
  const retry = await create();
  expect(retry.body).toMatchObject({
    userId: staff.userId,
    verificationDelivery: 'Sent',
  });
  expect(mail).toHaveBeenCalledTimes(1);
  expect(mockIdp.messages).toEqual([]);

  const link: unknown = mail.mock.calls[0][1];
  if (typeof link !== 'string') throw new Error('Missing verification link.');
  const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
  const sync = jest
    .spyOn(AccessClient.prototype, 'completeStaff')
    .mockRejectedValueOnce(new ServiceUnavailableException());
  try {
    await api
      .post('/api/auth/cognito/invitations/verify')
      .set('Origin', webOrigin)
      .send({ token })
      .expect(201);
    const pending = await prisma.cognitoProvisioning.findUniqueOrThrow({
      where: { userId: staff.userId },
    });
    expect(pending).toMatchObject({
      phase: 'ProvisionIdentity',
      lastError: 'ACCESS_ENROLLMENT_FAILED',
    });
    expect(mockIdp.messages).toEqual(['SUPPRESS']);
    expect(
      await prisma.user.findUnique({ where: { id: staff.userId, tenantId } }),
    ).toMatchObject({ cognitoSub: null, isActive: false });
    await api
      .post(`${staffRoute}/${staff.userId}/actions`)
      .set('Cookie', cookie)
      .set('Origin', webOrigin)
      .send({ action: 'retry' })
      .expect(201);
  } finally {
    sync.mockRestore();
  }
  const subject = mockIdp.getSubject(email);
  if (!subject) throw new Error('Missing enrolled Cognito subject.');
  expect(mockIdp.messages).toEqual(['SUPPRESS', 'RESEND']);
  expect(
    await prisma.user.findUnique({ where: { id: staff.userId, tenantId } }),
  ).toMatchObject({
    cognitoSub: subject,
    isActive: true,
    emailVerified: true,
    passwordHash: null,
  });
  const linked =
    await queryAccessFixture(`SELECT count(*) FROM "AccessStaffEnrollment" e
    JOIN "AccessUser" u ON u."subject" = e."subject"
    JOIN "AccessMembership" m ON m."userId" = u.id AND m."productKey" = e."productKey" AND m."tenantId" = e."tenantId"
    WHERE e."productUserId" = '${staff.userId}' AND e."subject" = '${subject}' AND m."roleKey" = 'carer' AND m.enabled AND NOT m."canManage"`);
  expect(linked.stdout.trim()).toBe('1');
  const consoleRes = await api
    .get('/api/access-admin')
    .set('Cookie', cookie)
    .expect(200);
  expect(accessConsoleSchema.parse(consoleRes.body).members).toContainEqual(
    expect.objectContaining({
      name: longName,
      roleKey: 'carer',
      enabled: true,
    }),
  );

  const conflictOutput = await create({
    ...account,
    requestId: randomUUID(),
    email: conflictEmail,
    fullName: 'Duplicate Staff',
  });
  const conflictStaff = managedAccountStatusSchema.parse(conflictOutput.body);
  expect(mail).toHaveBeenCalledTimes(2);
  const conflictLink: unknown = mail.mock.calls[1][1];
  if (typeof conflictLink !== 'string')
    throw new Error('Missing conflict verification link.');
  const conflictToken = new URLSearchParams(
    new URL(conflictLink).hash.slice(1),
  ).get('token');
  await api
    .post('/api/auth/cognito/invitations/verify')
    .set('Origin', webOrigin)
    .send({ token: conflictToken })
    .expect(201);
  expect(
    await prisma.cognitoProvisioning.findUniqueOrThrow({
      where: { userId: conflictStaff.userId },
    }),
  ).toMatchObject({
    phase: 'ProvisionIdentity',
    lastError: 'IDENTITY_CONFLICT',
  });
  expect(
    await prisma.user.findUnique({
      where: { id: conflictStaff.userId, tenantId },
    }),
  ).toMatchObject({ cognitoSub: null, isActive: false });
  expect(mockSend).not.toHaveBeenCalled();
  return { userId: staff.userId, subject };
}

export async function verifyDelegatedLifecycle(
  api: ReturnType<typeof request>,
  cookie: string,
  webOrigin: string,
  userId: string,
  staffSession: { access: string; refresh: string },
  issuer: string,
  mockIdp: MockIdp,
  mockSend: jest.Mock,
) {
  const badCallback = await api
    .get('/api/auth/cognito/callback?state=invalid&code=fake')
    .expect(303);
  expect(badCallback.headers.location).toBe(
    `${webOrigin}/login?cognito=failed`,
  );

  const logout = await api
    .post('/api/auth/logout')
    .set('Cookie', staffSession.refresh)
    .set('Origin', webOrigin)
    .send({})
    .expect(201);
  expect(
    String((logout.body as { signOutUrl?: unknown }).signOutUrl),
  ).toContain(`${issuer}/logout?`);
  await api.post('/api/auth/me').set('Cookie', staffSession.access).expect(401);

  for (const action of ['disable', 'enable', 'reset-password'] as const) {
    await api
      .post(`/api/managed-staff/accounts/${userId}/actions`)
      .set('Cookie', cookie)
      .set('Origin', webOrigin)
      .send({ action })
      .expect(201);
  }
  expect(mockIdp.operations).toEqual(['disable', 'enable', 'reset-password']);
  expect(mockSend).not.toHaveBeenCalled();
}

export async function verifySdkOnboarding(
  accessOrigin: string,
  issuer: string,
) {
  const sdk = createAuthAccessSdkFromEnv(
    {
      AUTH_ACCESS_URL: accessOrigin,
      AUTH_ACCESS_PRODUCT: secondProduct,
      AUTH_ACCESS_SERVICE_TOKEN: secondToken,
      AUTH_ACCESS_ENROLLMENT_MODE: 'all',
      AUTH_ACCESS_OAUTH_DELEGATED: 'true',
      AUTH_ACCESS_PROVISIONING_DELEGATED: 'true',
    },
    { defaultProduct: secondProduct, requireCognitoAuthFlag: false },
  );
  if (!sdk) throw new Error('Expected SDK configuration.');
  const sdkTenant = randomUUID();
  const onboarded = await sdk.onboardTenantWithAdmin({
    tenantId: sdkTenant,
    roles: [{ key: 'admin', name: 'Admin', permissions: ['medication.read'] }],
    productUserId: randomUUID(),
    email: 'sdk-admin@example.invalid',
    fullName: 'SDK Admin',
    roleKey: 'admin',
  });
  expect(onboarded).toMatchObject({
    tenant: {
      product: secondProduct,
      tenantId: sdkTenant,
      enabled: true,
      membersCount: 0,
    },
    invited: true,
  });
  await expect(
    sdk.check({
      issuer,
      subject: onboarded.identity.subject,
      tenantId: sdkTenant,
      authenticatedAt: new Date().toISOString(),
    }),
  ).resolves.toEqual({ permissions: ['medication.read'], canManage: true });
}
