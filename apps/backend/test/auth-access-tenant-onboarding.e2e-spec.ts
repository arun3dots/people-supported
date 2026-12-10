import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { prisma } from '@repo/db';
import { accessConsoleSchema, EMPTY_ROLE_PERMISSIONS } from '@repo/schema';
import * as bcrypt from 'bcrypt';
import cookieParser from 'cookie-parser';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AuditDbService } from '../src/audit/audit-db.service';
import { AuditService } from '../src/audit/audit.service';
import { AuthModule } from '../src/auth/auth.module';
import { MailService } from '../src/common/mail/mail.service';
import { OrganizationDocumentsService } from '../src/tenants/organization-documents.service';
import { TenantsModule } from '../src/tenants/tenants.module';
import {
  assertDisposableAccessDatabases,
  findCookie,
  PermissionFixtureController,
  queryAccessFixture,
  startDelegatedAccessEnv,
} from './auth-access-db.fixture';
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
  'SuperAdmin tenant onboarding with automatic Cognito + Auth & Access provisioning',
  () => {
    let provider: Awaited<ReturnType<typeof startProvider>>;
    let mockIdp: Awaited<ReturnType<typeof startMockCognitoIdp>>;
    let access: Awaited<ReturnType<typeof startDelegatedAccessEnv>>;
    let app: INestApplication;
    const verificationMail = jest.fn().mockResolvedValue(undefined);
    const notificationMail = jest.fn().mockResolvedValue(undefined);
    const superAdminEmail = `superadmin-${randomUUID()}@example.invalid`;
    const superAdminPassword = 'SuperAdminFixture123!';
    let superAdminCookie: string;
    const previousPaymentProvider = process.env.PAYMENT_PROVIDER;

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
        PAYMENT_PROVIDER: 'manual',
      });

      const superAdminRole = await prisma.role.upsert({
        where: { id: '00000000-0000-4000-8000-000000000001' },
        update: {},
        create: {
          id: '00000000-0000-4000-8000-000000000001',
          name: 'SuperAdmin',
          isSystem: true,
          permissions: EMPTY_ROLE_PERMISSIONS,
        },
      });
      await prisma.user.create({
        data: {
          email: superAdminEmail,
          fullName: 'Fixture SuperAdmin',
          roleId: superAdminRole.id,
          tenantId: null,
          passwordHash: await bcrypt.hash(superAdminPassword, 4),
          emailVerified: true,
          isActive: true,
        },
      });

      const module = await Test.createTestingModule({
        imports: [AuthModule, TenantsModule],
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
        .useValue({
          sendVerificationEmail: verificationMail,
          sendManagedAccountVerification: jest.fn(),
          sendNotification: notificationMail,
        })
        .overrideProvider(OrganizationDocumentsService)
        .useValue({})
        .compile();

      app = module.createNestApplication({ logger: false });
      app.use(cookieParser());
      app.setGlobalPrefix('api');
      await app.init();

      const loginRes = await api()
        .post('/api/auth/login')
        .send({ email: superAdminEmail, password: superAdminPassword })
        .expect(201);
      superAdminCookie = findCookie(loginRes, 'access_token');
    }, 30_000);

    afterAll(async () => {
      if (previousPaymentProvider === undefined) {
        delete process.env.PAYMENT_PROVIDER;
      } else {
        process.env.PAYMENT_PROVIDER = previousPaymentProvider;
      }
      await app?.close();
      await access?.stop();
      await mockIdp?.close();
      await provider?.close();
      await queryAccessFixture(cleanAccessSql);
      await prisma.$disconnect();
    });

    it('creates tenant without password, provisions Cognito + Auth & Access on verify, and syncs suspend/retry', async () => {
      const adminEmail = `admin-${randomUUID()}@onboarded-home.invalid`;
      const created = await api()
        .post('/api/super-admin/tenants')
        .set('Cookie', superAdminCookie)
        .send({
          name: 'Oakwood Supported Living',
          subdomain: `oakwood-${randomUUID().slice(0, 8)}`,
          addressLine1: '10 Downing Street',
          city: 'London',
          postcode: 'SW1A 1AA',
          primaryContactName: 'Oakwood Admin',
          primaryContactEmail: adminEmail,
          primaryContactPhone: '+44 20 7946 0958',
        })
        .expect(201);
      const newTenantId = (created.body as { id: string }).id;
      expect(created.body).toMatchObject({ status: 'Pending' });

      const pendingAdmin = await prisma.user.findFirstOrThrow({
        where: { tenantId: newTenantId, email: adminEmail },
        include: { cognitoProvisioning: true },
      });
      expect(pendingAdmin.authMode).toBe('Cognito');
      expect(pendingAdmin.cognitoProvisioning).toMatchObject({
        email: adminEmail,
        phase: 'VerifyEmail',
        accessRequested: true,
      });

      const verifyToken = String(verificationMail.mock.calls[0]?.[1]);
      const verified = await api()
        .get(`/api/tenants/verify?token=${encodeURIComponent(verifyToken)}`)
        .expect(200);
      expect(verified.body).toEqual({
        success: true,
        email: adminEmail,
        cognitoProvisioned: true,
      });

      const linkedAdmin = await prisma.user.findUniqueOrThrow({
        where: { id: pendingAdmin.id },
        include: { cognitoProvisioning: true },
      });
      expect(linkedAdmin.emailVerified).toBe(true);
      expect(linkedAdmin.cognitoSub).toBeTruthy();
      expect(linkedAdmin.cognitoProvisioning).toMatchObject({
        phase: 'Invited',
        invitationDelivery: 'Sent',
      });

      const adminCookie = await cognitoLogin(linkedAdmin.cognitoSub);
      const consoleRes = await api()
        .get('/api/access-admin')
        .set('Cookie', adminCookie)
        .expect(200);
      const parsedConsole = accessConsoleSchema.parse(consoleRes.body);
      expect(parsedConsole.roles.map((r) => r.key)).toEqual([
        'admin',
        'carer',
        'manager',
        'nurse',
      ]);
      await api()
        .get('/api/permission-fixture')
        .set('Cookie', adminCookie)
        .expect(200);

      await api()
        .post('/api/auth/login')
        .send({ email: adminEmail, password: 'WrongPassword123!' })
        .expect(401);

      await api()
        .patch(`/api/super-admin/tenants/${newTenantId}/status`)
        .set('Cookie', superAdminCookie)
        .send({ status: 'Suspended' })
        .expect(200);
      await api()
        .get('/api/permission-fixture')
        .set('Cookie', adminCookie)
        .expect(401);

      await api()
        .patch(`/api/super-admin/tenants/${newTenantId}/status`)
        .set('Cookie', superAdminCookie)
        .send({ status: 'Active' })
        .expect(200);
      const retried = await api()
        .post(`/api/super-admin/tenants/${newTenantId}/provision-cognito`)
        .set('Cookie', superAdminCookie)
        .send({})
        .expect(201);
      expect(retried.body).toMatchObject({
        tenantId: newTenantId,
        userId: linkedAdmin.id,
        provisioned: true,
        invited: true,
        phase: 'Invited',
      });
    });

    it('Option B: defers Cognito invite on paid tenant creation and provisions + invites admin automatically on payment', async () => {
      verificationMail.mockClear();
      notificationMail.mockClear();

      const pkg = await prisma.subscriptionPackage.create({
        data: {
          name: `Plan-${randomUUID().slice(0, 6)}`,
          priceMonthly: 99,
          residentLimit: 20,
          staffLimit: 30,
          featureFlags: {},
          currency: 'GBP',
          isPublic: true,
          isActive: true,
          isCustom: false,
        },
      });

      const adminEmail = `paid-admin-${randomUUID()}@onboarded-home.invalid`;
      const created = await api()
        .post('/api/super-admin/tenants')
        .set('Cookie', superAdminCookie)
        .send({
          name: 'Maple Grove Care',
          subdomain: `maple-${randomUUID().slice(0, 8)}`,
          addressLine1: '20 Downing Street',
          city: 'London',
          postcode: 'SW1A 2AA',
          primaryContactName: 'Maple Admin',
          primaryContactEmail: adminEmail,
          primaryContactPhone: '+44 20 7946 0959',
          packageId: pkg.id,
        })
        .expect(201);

      const newTenantId = (created.body as { id: string }).id;
      const paymentUrl = (created.body as { paymentUrl?: string }).paymentUrl;
      expect(paymentUrl).toContain('/pay/');
      const paymentToken = paymentUrl!.split('/pay/')[1];

      // Pre-payment verification email was deferred; only payment link email was sent
      expect(verificationMail).not.toHaveBeenCalled();
      expect(notificationMail).toHaveBeenCalledTimes(1);

      const pendingAdmin = await prisma.user.findFirstOrThrow({
        where: { tenantId: newTenantId, email: adminEmail },
        include: { cognitoProvisioning: true },
      });
      expect(pendingAdmin.cognitoProvisioning).toMatchObject({
        phase: 'VerifyEmail',
        verificationDelivery: 'NotSent',
        invitationDelivery: 'NotSent',
      });

      // Completing payment immediately activates tenant + provisions Cognito + invites admin
      await api()
        .post('/api/payments/manual-confirm')
        .send({ token: paymentToken })
        .expect(201);

      const updatedTenant = await prisma.tenant.findUniqueOrThrow({
        where: { id: newTenantId },
      });
      expect(updatedTenant).toMatchObject({
        status: 'Active',
        subscriptionStatus: 'active',
      });

      const invitedAdmin = await prisma.user.findUniqueOrThrow({
        where: { id: pendingAdmin.id },
        include: { cognitoProvisioning: true },
      });
      expect(invitedAdmin.emailVerified).toBe(true);
      expect(invitedAdmin.verificationToken).toBeNull();
      expect(invitedAdmin.cognitoSub).toBeTruthy();
      expect(invitedAdmin.cognitoProvisioning).toMatchObject({
        phase: 'Invited',
        invitationDelivery: 'Sent',
      });

      const adminCookie = await cognitoLogin(invitedAdmin.cognitoSub);
      await api()
        .get('/api/access-admin')
        .set('Cookie', adminCookie)
        .expect(200);

      // Duplicate payment confirmation is idempotent
      await api()
        .post('/api/payments/manual-confirm')
        .send({ token: paymentToken })
        .expect(201);
    });
  },
);
