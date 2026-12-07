import {
  accessConsoleSchema,
  accessDecisionSchema,
  accessDirectoryIdentitySchema,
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
  type AccessDirectoryEnsure,
  type AccessDirectoryIdentity,
  type AccessDirectoryOperate,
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
  type AccessTenantEnrollResult,
  type CompleteAccessStaff,
  type z,
} from "@repo/schema";
import {
  loadAuthAccessConfig,
  type AuthAccessConfig,
  type AuthAccessEnrollmentMode,
  type LoadAuthAccessConfigOptions,
} from "./config";
import { requestAuthAccess } from "./http";

export interface OnboardTenantWithAdminInput {
  tenantId: string;
  roles: AccessRoleCreate[];
  productUserId: string;
  email: string;
  fullName: string;
  roleKey: string;
  subject?: string | null;
  providerUsername?: string | null;
  sendInvite?: boolean;
}

export interface OnboardTenantWithAdminResult {
  tenant: AccessTenantEnrollResult;
  identity: AccessDirectoryIdentity;
  accessUserId: string;
  invited: boolean;
}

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

  async onboardTenantWithAdmin(
    input: OnboardTenantWithAdminInput,
  ): Promise<OnboardTenantWithAdminResult> {
    const tenant = await this.enrollTenant({
      tenantId: input.tenantId,
      roles: input.roles,
      users: [],
    });
    const identity = await this.ensureDirectoryIdentity({
      tenantId: input.tenantId,
      productUserId: input.productUserId,
      email: input.email,
      fullName: input.fullName,
      subject: input.subject ?? null,
      providerUsername: input.providerUsername ?? null,
    });
    const admin = await this.bootstrapTenantAdmin(input.tenantId, {
      subject: identity.subject,
      name: input.fullName,
      roleKey: input.roleKey,
    });
    const invited = input.sendInvite !== false;
    if (invited) {
      await this.operateDirectory({
        tenantId: input.tenantId,
        productUserId: input.productUserId,
        email: input.email,
        subject: identity.subject,
        providerUsername: identity.username,
        operation: "invite",
      });
    }
    return { tenant, identity, accessUserId: admin.userId, invited };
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
      accessStaffResultSchema,
      10_000,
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
