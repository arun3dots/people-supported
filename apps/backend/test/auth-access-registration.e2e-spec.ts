import {
  ConflictException,
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { prisma } from '@repo/db';
import {
  EMPTY_ROLE_PERMISSIONS,
  supportedLivingAccessCatalog,
} from '@repo/schema';
import cookieParser from 'cookie-parser';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AuditDbService } from '../src/audit/audit-db.service';
import { AuditService } from '../src/audit/audit.service';
import { AccessClient } from '../src/auth-access/integration/access-client';
import { AuthModule } from '../src/auth/auth.module';
import { MailService } from '../src/common/mail/mail.service';
import {
  assertDisposableAccessDatabases,
  findCookie,
  PermissionFixtureController,
  productKey,
  queryAccessFixture,
  secondProduct,
  secondToken,
  startDelegatedAccessEnv,
  subject,
} from './auth-access-db.fixture';
import { verifySdkOnboarding } from './auth-access-staff.fixture';
import { seedCognitoFixture, tenantId, userId } from './cognito-db.fixture';
import {
  clientId,
  clientSecret,
  startProvider,
} from './cognito-provider.fixture';
import { startMockCognitoIdp } from './mock-cognito-idp.fixture';

const webOrigin = 'http://127.0.0.1:3000';
const token = randomBytes(32).toString('base64url');
const cleanAccessSql =
  'TRUNCATE "AccessLoginAttempt","AccessStaffEnrollment","AccessMembership","AccessRole","AccessTenant","AccessUser","AccessProduct" CASCADE';

const describeFixture =
  process.env.AUTH_ACCESS_DATABASE_URL && process.env.COGNITO_DISPOSABLE_DB
    ? describe
    : describe.skip;

describeFixture(
  'Auth & Access API-driven registration and dynamic enrollment',
  () => {
    let provider: Awaited<ReturnType<typeof startProvider>>;
    let mockIdp: Awaited<ReturnType<typeof startMockCognitoIdp>>;
    let access: Awaited<ReturnType<typeof startDelegatedAccessEnv>>;
    let product: INestApplication;
    let accessClient: AccessClient;
    let adminCookie: string;

    const productApi = () => request(product.getHttpServer());
    const accessApi = () => request(access.origin);
    const secondPost = (path: string, body: object, bearer = secondToken) =>
      accessApi()
        .post(`/internal/access/${secondProduct}/${path}`)
        .set('Authorization', `Bearer ${bearer}`)
        .send(body);

    async function login(account: string) {
      provider.setSubject(account);
      const started = await productApi()
        .get('/api/auth/cognito/start')
        .expect(303);
      const redirect = await fetch(String(started.headers.location), {
        redirect: 'manual',
      });
      const callback = new URL(redirect.headers.get('location') ?? '');
      const result = await productApi()
        .get(`${callback.pathname}${callback.search}`)
        .set('Cookie', findCookie(started, 'sl_cognito_binding'))
        .expect(303);
      return findCookie(result, 'access_token');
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
        token,
        clientId,
        clientSecret,
      });
      delete process.env.AUTH_ACCESS_TENANT_IDS;
      Object.assign(process.env, {
        AUTH_ACCESS_ENROLLMENT_MODE: 'dynamic',
        AUTH_ACCESS_AUTO_SYNC_PRODUCT: 'true',
        AUTH_ACCESS_TENANT_CACHE_TTL_MS: '60000',
      });
      await seedCognitoFixture({
        subject,
        email: 'registration-admin@example.invalid',
        subdomain: 'access-registration',
      });
      const adminRoleId = randomUUID();
      await prisma.role.create({
        data: {
          id: adminRoleId,
          name: 'Admin',
          isSystem: true,
          permissions: EMPTY_ROLE_PERMISSIONS,
        },
      });
      await prisma.user.update({
        where: { id: userId, tenantId },
        data: { roleId: adminRoleId },
      });
      const module = await Test.createTestingModule({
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
        .useValue({ sendManagedAccountVerification: jest.fn() })
        .compile();
      product = module.createNestApplication({ logger: false });
      product.use(cookieParser());
      product.setGlobalPrefix('api');
      await product.init();
      accessClient = product.get(AccessClient);
    }, 30_000);

    afterAll(async () => {
      await product?.close();
      await access?.stop();
      await mockIdp?.close();
      await provider?.close();
      await queryAccessFixture(cleanAccessSql);
      await prisma.$disconnect();
    });

    it('auto-syncs supported-living on boot and supports idempotent product/sync', async () => {
      const autoSynced = await accessApi()
        .get(`/internal/access/${productKey}/tenants`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(autoSynced.body).toEqual({
        product: productKey,
        issuer: provider.origin,
        permissions: [...supportedLivingAccessCatalog],
        tenants: [],
      });

      const created = await secondPost('product/sync', {
        permissions: ['medication.read'],
      }).expect(200);
      expect(created.body).toEqual({
        product: secondProduct,
        issuer: provider.origin,
        permissions: ['medication.read'],
        created: true,
        updated: false,
      });

      const idempotent = await secondPost('product/sync', {
        permissions: ['medication.read'],
      }).expect(200);
      expect(idempotent.body).toMatchObject({ created: false, updated: false });

      const updated = await secondPost('product/sync', {
        permissions: ['medication.read', 'medication.write'],
      }).expect(200);
      expect(updated.body).toMatchObject({ created: false, updated: true });

      await secondPost('product/sync', {
        issuer: 'https://wrong.issuer.example/pool',
        permissions: ['medication.read'],
      }).expect(409);

      await secondPost(
        'product/sync',
        { permissions: ['medication.read'] },
        token,
      ).expect(401);
    });

    it('enrolls a tenant via API and immediately enforces permissions in dynamic mode', async () => {
      await expect(accessClient.isEnrolled(tenantId)).resolves.toBe(false);

      await secondPost('tenants/enroll', {
        tenantId,
        roles: [
          { key: 'admin', name: 'Admin', permissions: ['unregistered.read'] },
        ],
        users: [],
      }).expect(400);

      const enrolled = await accessClient.enrollTenant({
        tenantId,
        roles: [
          {
            key: 'operator',
            name: 'Operator',
            permissions: ['riskAssessments.read', 'riskAssessments.write'],
          },
          {
            key: 'carer',
            name: 'Carer',
            permissions: ['riskAssessments.read'],
          },
        ],
        users: [
          {
            subject,
            name: 'Dynamic Operator',
            roleKey: 'operator',
            canManage: true,
          },
        ],
      });
      expect(enrolled).toEqual({
        product: productKey,
        tenantId,
        enabled: true,
        rolesCount: 2,
        membersCount: 1,
      });

      await expect(
        accessClient.enrollTenant({
          tenantId,
          roles: [
            {
              key: 'carer',
              name: 'Carer',
              permissions: ['riskAssessments.read'],
            },
          ],
          users: [],
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      await expect(accessClient.isEnrolled(tenantId)).resolves.toBe(true);
      adminCookie = await login(subject);
      await productApi()
        .get('/api/permission-fixture')
        .set('Cookie', adminCookie)
        .expect(200);
    });

    it('supports two-step tenant enrollment and single-use bootstrap-admin', async () => {
      const flowBTenant = randomUUID();
      const enrollRes = await secondPost('tenants/enroll', {
        tenantId: flowBTenant,
        roles: [
          { key: 'admin', name: 'Admin', permissions: ['medication.read'] },
        ],
        users: [],
      }).expect(201);
      expect(enrollRes.body).toMatchObject({
        product: secondProduct,
        tenantId: flowBTenant,
        enabled: true,
        membersCount: 0,
      });

      const identity = await secondPost('directory/ensure', {
        tenantId: flowBTenant,
        productUserId: randomUUID(),
        email: 'flowb-admin@example.invalid',
        fullName: 'Flow B Admin',
      }).expect(200);
      const createdSubject = (identity.body as { subject: string }).subject;

      const boot = await secondPost(`tenants/${flowBTenant}/bootstrap-admin`, {
        subject: createdSubject,
        name: 'Flow B Admin',
        roleKey: 'admin',
      }).expect(200);
      expect(boot.body).toMatchObject({ ok: true });

      await secondPost(`tenants/${flowBTenant}/bootstrap-admin`, {
        subject: randomUUID(),
        name: 'Second Admin',
        roleKey: 'admin',
      }).expect(409);

      const decision = await secondPost('check', {
        issuer: provider.origin,
        subject: createdSubject,
        tenantId: flowBTenant,
        authenticatedAt: new Date().toISOString(),
      }).expect(200);
      expect(decision.body).toEqual({
        permissions: ['medication.read'],
        canManage: true,
      });
    });

    it('updates tenant status dynamically, supports SDK onboarding, and fails closed', async () => {
      await verifySdkOnboarding(access.origin, provider.origin);

      await accessClient.setTenantStatus(tenantId, false);
      await expect(accessClient.isEnrolled(tenantId)).resolves.toBe(true);
      await productApi()
        .get('/api/permission-fixture')
        .set('Cookie', adminCookie)
        .expect(403);

      await accessClient.setTenantStatus(tenantId, true);
      await expect(accessClient.isEnrolled(tenantId)).resolves.toBe(true);
      await productApi()
        .get('/api/permission-fixture')
        .set('Cookie', adminCookie)
        .expect(200);

      await access.stop();
      accessClient.invalidateTenantCache();
      await expect(accessClient.isEnrolled(tenantId)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      await productApi()
        .get('/api/permission-fixture')
        .set('Cookie', adminCookie)
        .expect(503);
    });
  },
);
