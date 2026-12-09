import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { prisma } from '@repo/db';
import {
  managedAccountStatusSchema,
  userOrganizationsResponseSchema,
} from '@repo/schema';
import cookieParser from 'cookie-parser';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AuditDbService } from '../src/audit/audit-db.service';
import { AuditService } from '../src/audit/audit.service';
import { AuthModule } from '../src/auth/auth.module';
import { MailService } from '../src/common/mail/mail.service';
import {
  assertDisposableAccessDatabases,
  findCookie,
  PermissionFixtureController,
  queryAccessFixture,
  secondProduct,
  secondToken,
  startDelegatedAccessEnv,
} from './auth-access-db.fixture';
import {
  createAccessSdk,
  seedMultiOrgFixture,
  type MultiOrgSeedIds,
} from './auth-access-multi-org.fixture';
import {
  clientId,
  clientSecret,
  startProvider,
} from './cognito-provider.fixture';
import { startMockCognitoIdp } from './mock-cognito-idp.fixture';

const webOrigin = 'http://127.0.0.1:3000';
const cleanAccessSql =
  'TRUNCATE "AccessInvitation","AccessLoginAttempt","AccessStaffEnrollment","AccessMembership","AccessRole","AccessTenant","AccessUser","AccessProduct" CASCADE';

const describeFixture =
  process.env.AUTH_ACCESS_DATABASE_URL && process.env.COGNITO_DISPOSABLE_DB
    ? describe
    : describe.skip;

describeFixture(
  'Multi-organization & cross-application user identity and invitations',
  () => {
    let provider: Awaited<ReturnType<typeof startProvider>>;
    let mockIdp: Awaited<ReturnType<typeof startMockCognitoIdp>>;
    let access: Awaited<ReturnType<typeof startDelegatedAccessEnv>>;
    let app: INestApplication;
    let ids: MultiOrgSeedIds;
    const verificationMail = jest.fn().mockResolvedValue(undefined);
    const sharedEmail = `jmsobin-${randomUUID().slice(0, 8)}@example.invalid`;
    const serviceToken = randomBytes(32).toString('base64url');
    const api = () => request(app.getHttpServer());

    async function cognitoLogin(accountSubject: string) {
      provider.setSubject(accountSubject);
      const started = await api().get('/api/auth/cognito/start').expect(303);
      const redirect = await fetch(String(started.headers.location), {
        redirect: 'manual',
      });
      const callback = new URL(redirect.headers.get('location') ?? '');
      const done = await api()
        .get(`${callback.pathname}${callback.search}`)
        .set('Cookie', findCookie(started, 'sl_cognito_binding'))
        .expect(303);
      return findCookie(done, 'access_token');
    }

    function extractTokenFromMail(callIndex: number) {
      const link = String(verificationMail.mock.calls[callIndex]?.[1]);
      return new URLSearchParams(new URL(link).hash.slice(1)).get('token');
    }

    beforeAll(async () => {
      assertDisposableAccessDatabases();
      await queryAccessFixture(cleanAccessSql);
      provider = await startProvider();
      mockIdp = await startMockCognitoIdp('eu-north-1_Fixture');
      access = await startDelegatedAccessEnv({
        providerOrigin: provider.origin,
        idpOrigin: mockIdp.origin,
        webOrigin,
        token: serviceToken,
        clientId,
        clientSecret,
      });
      delete process.env.AUTH_ACCESS_TENANT_IDS;
      Object.assign(process.env, {
        AUTH_ACCESS_ENROLLMENT_MODE: 'dynamic',
        AUTH_ACCESS_AUTO_SYNC_PRODUCT: 'true',
      });

      ids = await seedMultiOrgFixture(access.origin, serviceToken);
      const mod = await Test.createTestingModule({
        imports: [AuthModule],
        controllers: [PermissionFixtureController],
      })
        .overrideProvider(AuditDbService)
        .useValue({})
        .overrideProvider(AuditService)
        .useValue({
          emitAuth: jest.fn().mockResolvedValue(undefined),
          emit: jest.fn().mockResolvedValue(undefined),
        })
        .overrideProvider(MailService)
        .useValue({ sendManagedAccountVerification: verificationMail })
        .compile();

      app = mod.createNestApplication({ logger: false });
      app.use(cookieParser());
      app.setGlobalPrefix('api');
      await app.init();
    }, 30_000);

    afterAll(async () => {
      await app?.close();
      await access?.stop();
      await mockIdp?.close();
      await provider?.close();
      await queryAccessFixture(cleanAccessSql);
      await prisma.$disconnect();
    });

    it('connects confirmed users across apps and orgs, switches orgs, and isolates disablement', async () => {
      const org1Cookie = await cognitoLogin(ids.org1AdminSub);
      const createOrg1 = await api()
        .post('/api/managed-staff/accounts')
        .set('Cookie', org1Cookie)
        .set('Origin', webOrigin)
        .send({
          requestId: randomUUID(),
          email: sharedEmail,
          fullName: 'Sobin JM',
          roleId: ids.org1CarerRoleId,
          branchId: ids.org1BranchId,
        })
        .expect(201);
      const org1Staff = managedAccountStatusSchema.parse(createOrg1.body);
      await api()
        .post('/api/auth/cognito/invitations/verify')
        .set('Origin', webOrigin)
        .send({ token: extractTokenFromMail(0) })
        .expect(201);
      const userSub = mockIdp.confirmUser(sharedEmail);

      // 1. Cross-app central invitation: Care Home (App B) invites same user as Manager
      const appBSdk = createAccessSdk(
        access.origin,
        secondProduct,
        secondToken,
      );
      await appBSdk.syncProduct({
        permissions: ['medication.read', 'medication.approve'],
      });
      await appBSdk.enrollTenant({
        tenantId: ids.org1Id,
        roles: [
          {
            key: 'admin',
            name: 'Admin',
            permissions: ['medication.read', 'medication.approve'],
          },
          {
            key: 'manager',
            name: 'Manager',
            permissions: ['medication.read', 'medication.approve'],
          },
        ],
        users: [
          {
            subject: ids.org1AdminSub,
            name: 'App B Admin',
            roleKey: 'admin',
            canManage: true,
          },
        ],
      });

      const appBActor = {
        issuer: provider.origin,
        subject: ids.org1AdminSub,
        tenantId: ids.org1Id,
        authenticatedAt: new Date().toISOString(),
      };
      const invitedAppB = await appBSdk.createInvitation({
        actor: appBActor,
        email: sharedEmail,
        fullName: 'Sobin JM',
        roleKey: 'manager',
      });
      expect(invitedAppB.invitation.existingIdentity).toBe(true);
      await expect(
        appBSdk.createInvitation({
          actor: appBActor,
          email: sharedEmail,
          fullName: 'Sobin JM',
          roleKey: 'manager',
        }),
      ).rejects.toThrow();

      const acceptedAppB = await appBSdk.acceptInvitation({
        token: invitedAppB.token,
      });
      expect(acceptedAppB).toMatchObject({
        ok: true,
        subject: userSub,
        roleKey: 'manager',
        alreadyConfirmed: true,
      });
      const appBCheck = await appBSdk.check({
        issuer: provider.origin,
        subject: userSub,
        tenantId: ids.org1Id,
        authenticatedAt: new Date().toISOString(),
      });
      expect(appBCheck.permissions).toEqual([
        'medication.read',
        'medication.approve',
      ]);

      // 2. Multi-org in Supported Living: Org 2 invites same user as Manager (no duplicate email error!)
      const org2Cookie = await cognitoLogin(ids.org2AdminSub);
      const createOrg2 = await api()
        .post('/api/managed-staff/accounts')
        .set('Cookie', org2Cookie)
        .set('Origin', webOrigin)
        .send({
          requestId: randomUUID(),
          email: sharedEmail,
          fullName: 'Sobin JM',
          roleId: ids.org2ManagerRoleId,
          branchId: ids.org2BranchId,
        })
        .expect(201);
      const org2Staff = managedAccountStatusSchema.parse(createOrg2.body);

      await api()
        .post('/api/managed-staff/accounts')
        .set('Cookie', org2Cookie)
        .set('Origin', webOrigin)
        .send({
          requestId: randomUUID(),
          email: sharedEmail,
          fullName: 'Sobin JM',
          roleId: ids.org2ManagerRoleId,
          branchId: ids.org2BranchId,
        })
        .expect(409);

      const resendBefore = mockIdp.messages.filter(
        (m) => m === 'RESEND',
      ).length;
      await api()
        .post('/api/auth/cognito/invitations/verify')
        .set('Origin', webOrigin)
        .send({ token: extractTokenFromMail(1) })
        .expect(201);
      expect(mockIdp.messages.filter((m) => m === 'RESEND').length).toBe(
        resendBefore,
      );
      expect(
        await prisma.cognitoProvisioning.findUniqueOrThrow({
          where: { userId: org2Staff.userId },
        }),
      ).toMatchObject({ phase: 'Activated', invitationDelivery: 'Sent' });

      // 3. Sign in & switch between Org 1 (Carer) and Org 2 (Manager)
      const userSessionCookie = await cognitoLogin(userSub);
      const orgsRes = await api()
        .get('/api/auth/organizations')
        .set('Cookie', userSessionCookie)
        .expect(200);
      expect(
        userOrganizationsResponseSchema.parse(orgsRes.body).organizations,
      ).toHaveLength(2);

      const switchRes = await api()
        .post('/api/auth/switch-organization')
        .set('Cookie', userSessionCookie)
        .set('Origin', webOrigin)
        .send({ tenantId: ids.org2Id })
        .expect(201);
      expect(switchRes.body).toMatchObject({
        success: true,
        tenantId: ids.org2Id,
      });
      const switchedCookie = findCookie(switchRes, 'access_token');

      const meRes = await api()
        .post('/api/auth/me')
        .set('Cookie', switchedCookie)
        .set('Origin', webOrigin)
        .expect(201);
      expect(meRes.body).toMatchObject({
        tenantId: ids.org2Id,
        roleName: 'Manager',
      });
      expect(meRes.body.permissions.riskAssessments.approve).toBe(true);

      // 4. Disable user in Org 2 -> must NOT call AdminDisableUser or break Org 1 / App B
      const disableBefore = mockIdp.operations.filter(
        (o) => o === 'disable',
      ).length;
      await api()
        .post(`/api/managed-staff/accounts/${org2Staff.userId}/actions`)
        .set('Cookie', org2Cookie)
        .set('Origin', webOrigin)
        .send({ action: 'disable' })
        .expect(201);
      expect(mockIdp.operations.filter((o) => o === 'disable').length).toBe(
        disableBefore,
      );

      const org1Again = await cognitoLogin(userSub);
      const org1Me = await api()
        .post('/api/auth/me')
        .set('Cookie', org1Again)
        .set('Origin', webOrigin)
        .expect(201);
      expect(org1Me.body).toMatchObject({
        userId: org1Staff.userId,
        tenantId: ids.org1Id,
        roleName: 'Carer',
      });

      await api()
        .post('/api/auth/switch-organization')
        .set('Cookie', org1Again)
        .set('Origin', webOrigin)
        .send({ tenantId: ids.org2Id })
        .expect(401);
    });
  },
);
