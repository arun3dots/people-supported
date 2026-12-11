import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { prisma } from '@repo/db';
import {
  cognitoDirectClientResultSchema,
  managedAccountStatusSchema,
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
  productKey,
  queryAccessFixture,
  startDelegatedAccessEnv,
} from './auth-access-db.fixture';
import {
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
  'Native direct Cognito login, MFA setup, refresh, logout, and forgot password',
  () => {
    let provider: Awaited<ReturnType<typeof startProvider>>;
    let mockIdp: Awaited<ReturnType<typeof startMockCognitoIdp>>;
    let access: Awaited<ReturnType<typeof startDelegatedAccessEnv>>;
    let app: INestApplication;
    let ids: MultiOrgSeedIds;
    const verificationMail = jest.fn().mockResolvedValue(undefined);
    const serviceToken = randomBytes(32).toString('base64url');
    const api = () => request(app.getHttpServer());

    beforeAll(async () => {
      assertDisposableAccessDatabases();
      await queryAccessFixture(cleanAccessSql);
      process.env.COGNITO_DIRECT_LOGIN_ENABLED = 'true';
      provider = await startProvider();
      mockIdp = await startMockCognitoIdp('eu-north-1_Fixture', {
        clientId,
        clientSecret,
        signDirectTokens: (claims) => provider.signDirectTokens(claims),
      });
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
      delete process.env.COGNITO_DIRECT_LOGIN_ENABLED;
      await app?.close();
      await access?.stop();
      await mockIdp?.close();
      await provider?.close();
      await queryAccessFixture(cleanAccessSql);
      await prisma.$disconnect();
    });

    async function cognitoOAuthAdminCookie() {
      provider.setSubject(ids.org1AdminSub);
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

    it('completes NEW_PASSWORD_REQUIRED -> MFA_SETUP -> session -> refresh -> local logout -> TOTP login -> forgot password', async () => {
      const adminCookie = await cognitoOAuthAdminCookie();
      const userEmail = `direct-${randomUUID().slice(0, 8)}@example.invalid`;
      const created = await api()
        .post('/api/managed-staff/accounts')
        .set('Cookie', adminCookie)
        .set('Origin', webOrigin)
        .send({
          requestId: randomUUID(),
          email: userEmail,
          fullName: 'Direct UI User',
          roleId: ids.org1CarerRoleId,
          branchId: ids.org1BranchId,
        })
        .expect(201);
      const staff = managedAccountStatusSchema.parse(created.body);
      const verifyLink = String(verificationMail.mock.calls[0]?.[1]);
      const verifyToken = new URLSearchParams(
        new URL(verifyLink).hash.slice(1),
      ).get('token');
      await api()
        .post('/api/auth/cognito/invitations/verify')
        .set('Origin', webOrigin)
        .send({ token: verifyToken })
        .expect(201);

      const tempPassword = 'TempPassword123!';
      const newPassword = 'StrongUserPass123!';
      mockIdp.setTempPassword(userEmail, tempPassword);

      // Wrong password fails with 401
      await api()
        .post('/api/auth/cognito/direct/login')
        .set('Origin', webOrigin)
        .send({ email: userEmail, password: 'WrongPassword!' })
        .expect(401);

      // Step 1: Login returns NEW_PASSWORD_REQUIRED challenge
      const step1 = await api()
        .post('/api/auth/cognito/direct/login')
        .set('Origin', webOrigin)
        .send({ email: userEmail, password: tempPassword })
        .expect(200);
      const parsed1 = cognitoDirectClientResultSchema.parse(step1.body);
      expect(parsed1).toMatchObject({
        status: 'CHALLENGE',
        challenge: 'NEW_PASSWORD_REQUIRED',
      });
      if (parsed1.status !== 'CHALLENGE') throw new Error('Expected challenge');

      // Step 2: Submit new password -> transitions to MFA_SETUP with QR code + secret
      const step2 = await api()
        .post('/api/auth/cognito/direct/respond')
        .set('Origin', webOrigin)
        .send({ challengeToken: parsed1.challengeToken, newPassword })
        .expect(200);
      const parsed2 = cognitoDirectClientResultSchema.parse(step2.body);
      expect(parsed2).toMatchObject({
        status: 'CHALLENGE',
        challenge: 'MFA_SETUP',
        totpSecret: 'JBSWY3DPEHPK3PXP',
      });
      if (parsed2.status !== 'CHALLENGE') throw new Error('Expected MFA_SETUP');
      expect(parsed2.qrCodeDataUrl?.startsWith('data:image/png;base64,')).toBe(
        true,
      );

      // Step 3: Verify TOTP code -> sets RS256 session cookies
      const step3 = await api()
        .post('/api/auth/cognito/direct/respond')
        .set('Origin', webOrigin)
        .send({ challengeToken: parsed2.challengeToken, code: '123456' })
        .expect(200);
      const parsed3 = cognitoDirectClientResultSchema.parse(step3.body);
      expect(parsed3).toMatchObject({
        status: 'AUTHENTICATED',
        user: {
          id: staff.userId,
          tenantId: ids.org1Id,
          roleName: 'Carer',
          mfaVerified: true,
        },
      });
      const accessCookie = findCookie(step3, 'access_token');
      const refreshCookie = findCookie(step3, 'refresh_token');

      await api()
        .post('/api/auth/me')
        .set('Cookie', accessCookie)
        .set('Origin', webOrigin)
        .expect(201);

      // Initial rotating refresh succeeds even when Cognito omits amr on refresh
      const initialRefreshed = await api()
        .post('/api/auth/refresh')
        .set('Cookie', refreshCookie)
        .set('Origin', webOrigin)
        .send({})
        .expect(201);
      expect(findCookie(initialRefreshed, 'refresh_token')).not.toBe(
        refreshCookie,
      );

      // Refresh works with non-UUID Cognito usernames (SECRET_HASH uses cognito:username)
      mockIdp.setUsernameOverride(userEmail, 'console-admin-username');
      const relogin = await api()
        .post('/api/auth/cognito/direct/login')
        .set('Origin', webOrigin)
        .send({ email: userEmail, password: newPassword })
        .expect(200);
      const reloginMfa = cognitoDirectClientResultSchema.parse(relogin.body);
      if (reloginMfa.status !== 'CHALLENGE')
        throw new Error('Expected SOFTWARE_TOKEN_MFA');
      const reloginDone = await api()
        .post('/api/auth/cognito/direct/respond')
        .set('Origin', webOrigin)
        .send({ challengeToken: reloginMfa.challengeToken, code: '123456' })
        .expect(200);
      const reloginRefreshCookie = findCookie(reloginDone, 'refresh_token');

      // Refresh rotates Cognito refresh token even when Cognito omits amr on refresh
      const refreshed = await api()
        .post('/api/auth/refresh')
        .set('Cookie', reloginRefreshCookie)
        .set('Origin', webOrigin)
        .send({})
        .expect(201);
      const nextRefreshCookie = findCookie(refreshed, 'refresh_token');
      expect(nextRefreshCookie).not.toBe(reloginRefreshCookie);

      // Refresh also succeeds when AWS Cognito omits a rotated RefreshToken (default App Client setting)
      mockIdp.setRotateRefreshTokens(false);
      const nonRotating = await api()
        .post('/api/auth/refresh')
        .set('Cookie', nextRefreshCookie)
        .set('Origin', webOrigin)
        .send({})
        .expect(201);
      mockIdp.setRotateRefreshTokens(true);
      const nonRotatingAccess = findCookie(nonRotating, 'access_token');
      const nonRotatingRefresh = findCookie(nonRotating, 'refresh_token');
      expect(nonRotatingRefresh).not.toBe(nextRefreshCookie);
      await api()
        .post('/api/auth/me')
        .set('Cookie', nonRotatingAccess)
        .set('Origin', webOrigin)
        .expect(201);

      // Logout stays on local /login (never amazoncognito.com) and still revokes the Cognito token
      const logoutRes = await api()
        .post('/api/auth/logout')
        .set('Cookie', nonRotatingRefresh)
        .set('Origin', webOrigin)
        .expect(201);
      expect(logoutRes.body).toEqual({
        success: true,
        signOutUrl: `${webOrigin}/login`,
      });
      expect(mockIdp.directRevokedCount()).toBe(1);

      // Subsequent login prompts SOFTWARE_TOKEN_MFA
      const loginAgain = await api()
        .post('/api/auth/cognito/direct/login')
        .set('Origin', webOrigin)
        .send({ email: userEmail, password: newPassword })
        .expect(200);
      const mfaStep = cognitoDirectClientResultSchema.parse(loginAgain.body);
      expect(mfaStep).toMatchObject({
        status: 'CHALLENGE',
        challenge: 'SOFTWARE_TOKEN_MFA',
      });
      if (mfaStep.status !== 'CHALLENGE')
        throw new Error('Expected SOFTWARE_TOKEN_MFA');

      // Wrong 6-digit code fails
      await api()
        .post('/api/auth/cognito/direct/respond')
        .set('Origin', webOrigin)
        .send({ challengeToken: mfaStep.challengeToken, code: '000000' })
        .expect(400);

      // Correct 6-digit code succeeds
      await api()
        .post('/api/auth/cognito/direct/respond')
        .set('Origin', webOrigin)
        .send({ challengeToken: mfaStep.challengeToken, code: '123456' })
        .expect(200);

      // Forgot password + confirm allows signing in with reset password
      const resetPassword = 'ResetStrongPass123!';
      await api()
        .post('/api/auth/cognito/direct/forgot-password')
        .set('Origin', webOrigin)
        .send({ email: userEmail })
        .expect(200);
      await api()
        .post('/api/auth/cognito/direct/confirm-forgot-password')
        .set('Origin', webOrigin)
        .send({ email: userEmail, code: '654321', newPassword: resetPassword })
        .expect(200);
      const afterReset = await api()
        .post('/api/auth/cognito/direct/login')
        .set('Origin', webOrigin)
        .send({ email: userEmail, password: resetPassword })
        .expect(200);
      expect(afterReset.body).toMatchObject({
        status: 'CHALLENGE',
        challenge: 'SOFTWARE_TOKEN_MFA',
      });

      // Fail closed if IdP ever attempts to skip MFA without amr/acr proof
      mockIdp.setBypassMfa(userEmail);
      await api()
        .post('/api/auth/cognito/direct/login')
        .set('Origin', webOrigin)
        .send({ email: userEmail, password: resetPassword })
        .expect(401);
      expect(productKey).toBe('supported-living');
    });
  },
);
