import {
  accessConsoleSchema,
  accessDecisionSchema,
  accessDirectAuthResultSchema,
  accessDirectOkSchema,
  accessDirectoryIdentitySchema,
  accessDirectoryOperateResultSchema,
  accessInvitationAcceptResultSchema,
  accessInvitationCreateResultSchema,
  accessInvitationListResultSchema,
  accessOAuthIdentitySchema,
  accessOAuthRevokeResultSchema,
  accessOAuthStartResultSchema,
  accessProductSyncResultSchema,
  accessProductTenantsResultSchema,
  accessStaffResultSchema,
  accessTenantBootstrapAdminResultSchema,
  accessTenantEnrollResultSchema,
  accessTenantSummarySchema,
  type AccessActor,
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
  type z,
} from "@repo/schema";
import {
  loadAuthAccessConfig,
  type AuthAccessConfig,
  type AuthAccessEnrollmentMode,
  type LoadAuthAccessConfigOptions,
  type OnboardTenantWithAdminInput,
  type OnboardTenantWithAdminResult,
} from "./config";
import { requestAuthAccess } from "./http";
import { runOnboardTenantWithAdmin } from "./onboarding";

export type { OnboardTenantWithAdminInput, OnboardTenantWithAdminResult };

export class AuthAccessSdk {
  private dynamicTenants?: Set<string>;
  private dynamicExpiresAt = 0;
  private dynamicRefresh?: Promise<Set<string>>;

  constructor(readonly config: AuthAccessConfig) {}

  enrollmentMode(): AuthAccessEnrollmentMode {
    return this.config.mode;
  }

  delegatesProvisioning(): boolean {
    return this.config.provisioningDelegated;
  }

  delegatesOAuth(): boolean {
    return this.config.oauthDelegated;
  }

  invalidateTenantCache(): void {
    this.dynamicTenants = undefined;
    this.dynamicExpiresAt = 0;
  }

  async isEnrolled(tenantId?: string): Promise<boolean> {
    if (!tenantId) return false;
    const normalized = tenantId.toLowerCase();
    if (this.config.mode === "allowlist") {
      return this.config.tenants.has(normalized);
    }
    if (this.config.mode === "all") {
      return true;
    }
    if (this.dynamicTenants && Date.now() < this.dynamicExpiresAt) {
      return this.dynamicTenants.has(normalized);
    }
    const tenants = await this.refreshDynamicTenants();
    return tenants.has(normalized);
  }

  syncProduct(input: AccessProductSync) {
    return this.post(
      "product/sync",
      input,
      accessProductSyncResultSchema,
      5_000,
    );
  }

  listTenants() {
    return requestAuthAccess(this.config, {
      method: "GET",
      path: "tenants",
      schema: accessProductTenantsResultSchema,
      timeoutMs: 5_000,
    });
  }

  async enrollTenant(input: AccessTenantEnroll) {
    const result = await this.post(
      "tenants/enroll",
      input,
      accessTenantEnrollResultSchema,
      10_000,
    );
    this.invalidateTenantCache();
    return result;
  }

  bootstrapTenantAdmin(tenantId: string, input: AccessTenantBootstrapAdmin) {
    return this.post(
      `tenants/${encodeURIComponent(tenantId)}/bootstrap-admin`,
      input,
      accessTenantBootstrapAdminResultSchema,
      5_000,
    );
  }

  async setTenantStatus(tenantId: string, enabled: boolean) {
    const result = await this.post(
      `tenants/${encodeURIComponent(tenantId)}/status`,
      { enabled },
      accessTenantSummarySchema,
      5_000,
    );
    this.invalidateTenantCache();
    return result;
  }

  onboardTenantWithAdmin(
    input: OnboardTenantWithAdminInput,
  ): Promise<OnboardTenantWithAdminResult> {
    return runOnboardTenantWithAdmin(this, input);
  }

  check(actor: AccessActor) {
    return this.post("check", actor, accessDecisionSchema);
  }

  console(actor: AccessActor) {
    return this.post("console", actor, accessConsoleSchema);
  }

  createRole(actor: AccessActor, role: AccessRoleCreate) {
    return this.post("roles", { actor, role }, accessConsoleSchema);
  }

  updateRole(actor: AccessActor, key: string, role: AccessRoleUpdate) {
    return this.post(
      `roles/${encodeURIComponent(key)}`,
      { actor, role },
      accessConsoleSchema,
    );
  }

  updateMembership(
    actor: AccessActor,
    userId: string,
    membership: AccessMemberUpdate,
  ) {
    return this.post(
      `members/${encodeURIComponent(userId)}`,
      { actor, membership },
      accessConsoleSchema,
    );
  }

  reserveStaff(actor: AccessActor, productUserId: string, roleKey: string) {
    return this.post(
      "staff/reserve",
      { actor, productUserId, roleKey },
      accessStaffResultSchema,
    );
  }

  completeStaff(input: CompleteAccessStaff) {
    return this.post("staff/complete", input, accessStaffResultSchema);
  }

  ensureDirectoryIdentity(input: AccessDirectoryEnsure) {
    return this.post(
      "directory/ensure",
      input,
      accessDirectoryIdentitySchema,
      10_000,
    );
  }

  operateDirectory(input: AccessDirectoryOperate) {
    return this.post(
      "directory/operate",
      input,
      accessDirectoryOperateResultSchema,
      10_000,
    );
  }

  createInvitation(input: AccessInvitationCreate) {
    return this.post(
      "invitations",
      input,
      accessInvitationCreateResultSchema,
      10_000,
    );
  }

  listInvitations(actor: AccessActor) {
    return this.post(
      "invitations/list",
      { actor },
      accessInvitationListResultSchema,
      5_000,
    );
  }

  revokeInvitation(actor: AccessActor, invitationId: string) {
    return this.post(
      `invitations/${encodeURIComponent(invitationId)}/revoke`,
      { actor },
      accessStaffResultSchema,
      5_000,
    );
  }

  acceptInvitation(input: AccessInvitationAccept) {
    return this.post(
      "invitations/accept",
      input,
      accessInvitationAcceptResultSchema,
      15_000,
    );
  }

  startOAuth(input: AccessOAuthStart) {
    return this.post("oauth/start", input, accessOAuthStartResultSchema, 10_000);
  }

  exchangeOAuth(input: AccessOAuthExchange) {
    return this.post("oauth/exchange", input, accessOAuthIdentitySchema, 10_000);
  }

  refreshOAuth(input: AccessOAuthRefresh) {
    return this.post("oauth/refresh", input, accessOAuthIdentitySchema, 10_000);
  }

  revokeOAuth(input: AccessOAuthRevoke) {
    return this.post(
      "oauth/revoke",
      input,
      accessOAuthRevokeResultSchema,
      10_000,
    );
  }

  directLogin(input: AccessDirectLogin) {
    return this.post("direct/login", input, accessDirectAuthResultSchema, 10_000);
  }

  directRespond(input: AccessDirectRespond) {
    return this.post("direct/respond", input, accessDirectAuthResultSchema, 10_000);
  }

  directForgotPassword(input: AccessDirectForgotPassword) {
    return this.post("direct/forgot-password", input, accessDirectOkSchema, 10_000);
  }

  directConfirmForgotPassword(input: AccessDirectConfirmForgotPassword) {
    return this.post("direct/confirm-forgot-password", input, accessDirectOkSchema, 10_000);
  }

  private refreshDynamicTenants(): Promise<Set<string>> {
    if (!this.dynamicRefresh) {
      this.dynamicRefresh = this.listTenants()
        .then((result) => {
          // Cache every registered tenant ID (not only enabled ones) so a
          // disabled or suspended tenant stays enrolled and fails closed.
          const next = new Set(
            result.tenants.map((tenant) => tenant.tenantId.toLowerCase()),
          );
          this.dynamicTenants = next;
          this.dynamicExpiresAt = Date.now() + this.config.tenantCacheTtlMs;
          return next;
        })
        .catch((error) => {
          this.invalidateTenantCache();
          throw error;
        })
        .finally(() => {
          this.dynamicRefresh = undefined;
        });
    }
    return this.dynamicRefresh;
  }

  private post<T>(
    path: string,
    payload: object,
    schema: z.ZodType<T>,
    timeoutMs?: number,
  ): Promise<T> {
    return requestAuthAccess(this.config, {
      method: "POST",
      path,
      payload,
      schema,
      timeoutMs,
    });
  }
}

export function createAuthAccessSdkFromEnv(
  env: NodeJS.ProcessEnv,
  options?: LoadAuthAccessConfigOptions,
): AuthAccessSdk | undefined {
  const config = loadAuthAccessConfig(env, options);
  return config ? new AuthAccessSdk(config) : undefined;
}
