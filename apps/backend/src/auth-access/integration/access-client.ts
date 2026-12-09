import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  createAuthAccessSdkFromEnv,
  type AuthAccessSdk,
  type OnboardTenantWithAdminInput,
} from '@repo/auth-access-sdk';
import {
  supportedLivingAccessCatalog,
  type AccessActor,
  type AccessDecision,
  type AccessDirectConfirmForgotPassword,
  type AccessDirectForgotPassword,
  type AccessDirectLogin,
  type AccessDirectRespond,
  type AccessDirectoryEnsure,
  type AccessDirectoryOperate,
  type AccessInvitationAccept,
  type AccessInvitationCreate,
  type AccessMemberUpdate,
  type AccessOAuthExchange,
  type AccessOAuthRefresh,
  type AccessOAuthRevoke,
  type AccessOAuthStart,
  type AccessProductSync,
  type AccessRoleCreate,
  type AccessRoleUpdate,
  type AccessTenantBootstrapAdmin,
  type AccessTenantEnroll,
  type CompleteAccessStaff,
} from '@repo/schema';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import {
  loadAccessClientConfig,
  type AccessEnrollmentMode,
} from './access-client.config';
import {
  applySupportedLivingPermissions,
  mapAuthAccessError,
} from './access-client.http';

export { loadAccessClientConfig, type AccessEnrollmentMode };

@Injectable()
export class AccessClient implements OnModuleInit {
  private readonly sdk = createAuthAccessSdkFromEnv(process.env, {
    defaultProduct: 'supported-living',
    requireCognitoAuthFlag: true,
  });
  private readonly requests = new WeakMap<
    AuthenticatedUser,
    { actor: AccessActor; decision: AccessDecision }
  >();

  async onModuleInit() {
    if (
      this.sdk?.config.autoSyncProduct &&
      this.sdk.config.product === 'supported-living'
    ) {
      await this.syncProduct({
        permissions: [...supportedLivingAccessCatalog],
      });
    }
  }

  enrollmentMode(): AccessEnrollmentMode | undefined {
    return this.sdk?.enrollmentMode();
  }

  delegatesProvisioning() {
    return Boolean(this.sdk?.delegatesProvisioning());
  }

  delegatesOAuth() {
    return Boolean(this.sdk?.delegatesOAuth());
  }

  invalidateTenantCache() {
    this.sdk?.invalidateTenantCache();
  }

  async isEnrolled(tenantId?: string): Promise<boolean> {
    if (!tenantId || !this.sdk) return false;
    try {
      return await this.sdk.isEnrolled(tenantId);
    } catch (error) {
      mapAuthAccessError(error);
    }
  }

  async check(
    user: AuthenticatedUser,
    identity: { issuer: string; subject: string; authenticatedAt: Date },
  ) {
    if (!(await this.isEnrolled(user.tenantId)) || !user.tenantId) return;
    const actor: AccessActor = {
      issuer: identity.issuer,
      subject: identity.subject,
      tenantId: user.tenantId,
      authenticatedAt: identity.authenticatedAt.toISOString(),
    };
    const decision = await this.call((sdk) => sdk.check(actor));
    this.requests.set(user, { actor, decision });
    if (this.sdk?.config.product === 'supported-living') {
      applySupportedLivingPermissions(user, decision.permissions);
    }
  }

  async recheck(
    user: AuthenticatedUser,
    identity: { issuer: string; subject: string; authenticatedAt: Date },
  ) {
    try {
      await this.check(user, identity);
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) return false;
      throw error;
    }
  }

  allows(user: AuthenticatedUser, required: string[]) {
    const context = this.requests.get(user);
    return Boolean(
      context &&
      required.every((p) => context.decision.permissions.includes(p)),
    );
  }

  syncProduct(input: AccessProductSync) {
    return this.call((sdk) => sdk.syncProduct(input));
  }

  listTenants() {
    return this.call((sdk) => sdk.listTenants());
  }

  enrollTenant(input: AccessTenantEnroll) {
    return this.call((sdk) => sdk.enrollTenant(input));
  }

  bootstrapTenantAdmin(tenantId: string, input: AccessTenantBootstrapAdmin) {
    return this.call((sdk) => sdk.bootstrapTenantAdmin(tenantId, input));
  }

  setTenantStatus(tenantId: string, enabled: boolean) {
    return this.call((sdk) => sdk.setTenantStatus(tenantId, enabled));
  }

  onboardTenantWithAdmin(input: OnboardTenantWithAdminInput) {
    return this.call((sdk) => sdk.onboardTenantWithAdmin(input));
  }

  console(user: AuthenticatedUser) {
    return this.call((sdk) => sdk.console(this.actor(user)));
  }

  assertStaffAdmin(user: AuthenticatedUser, tenantId: string) {
    const actor = this.actor(user);
    if (actor.tenantId !== tenantId)
      throw new ForbiddenException('Staff enrollment tenant mismatch.');
    return actor;
  }

  reserveStaff(
    user: AuthenticatedUser,
    tenantId: string,
    productUserId: string,
    roleKey: string,
  ) {
    return this.call((sdk) =>
      sdk.reserveStaff(
        this.assertStaffAdmin(user, tenantId),
        productUserId,
        roleKey,
      ),
    );
  }

  completeStaff(input: CompleteAccessStaff) {
    return this.call((sdk) => sdk.completeStaff(input));
  }

  ensureDirectoryIdentity(input: AccessDirectoryEnsure) {
    return this.call((sdk) => sdk.ensureDirectoryIdentity(input));
  }

  operateDirectory(input: AccessDirectoryOperate) {
    return this.call((sdk) => sdk.operateDirectory(input));
  }

  createInvitation(
    user: AuthenticatedUser,
    input: Omit<AccessInvitationCreate, 'actor'>,
  ) {
    return this.call((sdk) =>
      sdk.createInvitation({ ...input, actor: this.actor(user) }),
    );
  }

  listInvitations(user: AuthenticatedUser) {
    return this.call((sdk) => sdk.listInvitations(this.actor(user)));
  }

  revokeInvitation(user: AuthenticatedUser, invitationId: string) {
    return this.call((sdk) =>
      sdk.revokeInvitation(this.actor(user), invitationId),
    );
  }

  acceptInvitation(input: AccessInvitationAccept) {
    return this.call((sdk) => sdk.acceptInvitation(input));
  }

  startOAuth(input: AccessOAuthStart) {
    return this.call((sdk) => sdk.startOAuth(input));
  }

  exchangeOAuth(input: AccessOAuthExchange) {
    return this.call((sdk) => sdk.exchangeOAuth(input));
  }

  refreshOAuth(input: AccessOAuthRefresh) {
    return this.call((sdk) => sdk.refreshOAuth(input));
  }

  revokeOAuth(input: AccessOAuthRevoke) {
    return this.call((sdk) => sdk.revokeOAuth(input));
  }

  directLogin(input: AccessDirectLogin) {
    return this.call((sdk) => sdk.directLogin(input));
  }

  directRespond(input: AccessDirectRespond) {
    return this.call((sdk) => sdk.directRespond(input));
  }

  directForgotPassword(input: AccessDirectForgotPassword) {
    return this.call((sdk) => sdk.directForgotPassword(input));
  }

  directConfirmForgotPassword(input: AccessDirectConfirmForgotPassword) {
    return this.call((sdk) => sdk.directConfirmForgotPassword(input));
  }

  createRole(user: AuthenticatedUser, role: AccessRoleCreate) {
    return this.call((sdk) => sdk.createRole(this.actor(user), role));
  }

  updateRole(user: AuthenticatedUser, key: string, role: AccessRoleUpdate) {
    return this.call((sdk) => sdk.updateRole(this.actor(user), key, role));
  }

  updateMembership(
    user: AuthenticatedUser,
    id: string,
    membership: AccessMemberUpdate,
  ) {
    return this.call((sdk) =>
      sdk.updateMembership(this.actor(user), id, membership),
    );
  }

  private actor(user: AuthenticatedUser) {
    const context = this.requests.get(user);
    if (!context?.decision.canManage || !user.mfaVerified) {
      throw new ForbiddenException(
        'Access administration permission required.',
      );
    }
    return context.actor;
  }

  private async call<T>(
    operation: (sdk: AuthAccessSdk) => Promise<T>,
  ): Promise<T> {
    if (!this.sdk) throw new UnauthorizedException();
    try {
      return await operation(this.sdk);
    } catch (error) {
      mapAuthAccessError(error);
    }
  }
}
