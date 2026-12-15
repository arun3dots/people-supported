import {
  accessServiceTokenSchema,
  accessSlugSchema,
  z,
  type AccessDirectoryIdentity,
  type AccessRoleCreate,
  type AccessTenantEnrollResult,
} from "@repo/schema";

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

export type AuthAccessEnrollmentMode = "allowlist" | "dynamic" | "all";

export interface AuthAccessConfig {
  origin: string;
  token: string;
  product: string;
  mode: AuthAccessEnrollmentMode;
  tenants: Set<string>;
  provisioningDelegated: boolean;
  oauthDelegated: boolean;
  autoSyncProduct: boolean;
  tenantCacheTtlMs: number;
}

export interface LoadAuthAccessConfigOptions {
  defaultProduct?: string;
  requireCognitoAuthFlag?: boolean;
}

const tenantSchema = z.array(z.string().uuid()).nonempty();
const modeSchema = z.enum(["allowlist", "dynamic", "all"]);
const ttlSchema = z.coerce.number().int().min(1_000).max(300_000);

function parseBooleanFlag(
  value: string | undefined,
  name: string,
): boolean | undefined {
  if (value === undefined) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`Invalid ${name}.`);
}

function parseEnrollmentMode(
  value: string | undefined,
): AuthAccessEnrollmentMode | undefined {
  if (value === undefined) return undefined;
  const parsed = modeSchema.safeParse(value.trim());
  if (!parsed.success) {
    throw new Error("Invalid AUTH_ACCESS_ENROLLMENT_MODE.");
  }
  return parsed.data;
}

function parseCacheTtlMs(value: string | undefined): number {
  if (value === undefined || !value.trim()) return 30_000;
  const parsed = ttlSchema.safeParse(value.trim());
  if (!parsed.success) {
    throw new Error("Invalid AUTH_ACCESS_TENANT_CACHE_TTL_MS.");
  }
  return parsed.data;
}

export function loadAuthAccessConfig(
  env: NodeJS.ProcessEnv,
  options: LoadAuthAccessConfigOptions = {},
): AuthAccessConfig | undefined {
  const defaultProduct = options.defaultProduct ?? "supported-living";
  const requireCognitoAuthFlag = options.requireCognitoAuthFlag ?? true;

  const provisioningDelegated =
    parseBooleanFlag(
      env.AUTH_ACCESS_PROVISIONING_DELEGATED,
      "AUTH_ACCESS_PROVISIONING_DELEGATED",
    ) ?? false;
  const oauthDelegated =
    parseBooleanFlag(
      env.AUTH_ACCESS_OAUTH_DELEGATED,
      "AUTH_ACCESS_OAUTH_DELEGATED",
    ) ?? false;
  const autoSyncProduct =
    parseBooleanFlag(
      env.AUTH_ACCESS_AUTO_SYNC_PRODUCT,
      "AUTH_ACCESS_AUTO_SYNC_PRODUCT",
    ) ?? false;
  const explicitMode = parseEnrollmentMode(env.AUTH_ACCESS_ENROLLMENT_MODE);
  const tenantCacheTtlMs = parseCacheTtlMs(env.AUTH_ACCESS_TENANT_CACHE_TTL_MS);
  const rawTenants = env.AUTH_ACCESS_TENANT_IDS?.trim();

  if (
    (explicitMode === "all" || explicitMode === "dynamic") &&
    Boolean(rawTenants)
  ) {
    throw new Error(
      "AUTH_ACCESS_TENANT_IDS cannot be combined with AUTH_ACCESS_ENROLLMENT_MODE=all or dynamic.",
    );
  }

  if ((!explicitMode || explicitMode === "allowlist") && !rawTenants) {
    if (explicitMode === "allowlist") {
      throw new Error(
        "AUTH_ACCESS_ENROLLMENT_MODE=allowlist requires AUTH_ACCESS_TENANT_IDS.",
      );
    }
    if (provisioningDelegated || oauthDelegated || autoSyncProduct) {
      throw new Error(
        "Delegated Auth & Access mode requires Auth & Access configuration.",
      );
    }
    return undefined;
  }

  if (requireCognitoAuthFlag && env.COGNITO_AUTH_ENABLED !== "true") {
    throw new Error(
      "Auth & Access enrollment requires Cognito authentication.",
    );
  }

  const mode: AuthAccessEnrollmentMode = explicitMode ?? "allowlist";
  const input = z
    .object({
      url: z.string().url(),
      token: accessServiceTokenSchema,
      product: accessSlugSchema,
      tenants:
        mode === "allowlist"
          ? tenantSchema
          : z.array(z.string().uuid()).optional(),
    })
    .safeParse({
      url: env.AUTH_ACCESS_URL,
      token: env.AUTH_ACCESS_SERVICE_TOKEN,
      product: env.AUTH_ACCESS_PRODUCT ?? defaultProduct,
      tenants:
        mode === "allowlist" && rawTenants
          ? rawTenants.split(",").map((id) => id.trim().toLowerCase())
          : undefined,
    });
  if (!input.success) {
    throw new Error("Invalid Auth & Access client configuration.");
  }

  const url = new URL(input.data.url);
  const local =
    env.NODE_ENV !== "production" &&
    ["127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new Error("Auth & Access requires a dedicated HTTPS origin.");
  }

  return {
    origin: url.origin,
    token: input.data.token,
    product: input.data.product,
    mode,
    tenants: new Set<string>(input.data.tenants ?? []),
    provisioningDelegated,
    oauthDelegated,
    autoSyncProduct,
    tenantCacheTtlMs,
  };
}
