import { accessSlugSchema, z, type AccessOAuthApp } from "@repo/schema";
import { parseEncryptionKey } from "./access-crypto.util";
import { parseRequiredAcrValues } from "./access-mfa.util";

export interface OAuthClientTarget {
  app: AccessOAuthApp;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  signOutUri: string;
  origin: string;
}

export interface ProductOAuthTargets {
  web: OAuthClientTarget;
  superadmin?: OAuthClientTarget;
}

export interface AccessOAuthSettings {
  region: string;
  poolId: string;
  directLoginEnabled: boolean;
  issuer: string;
  managedOrigin: string;
  requireAmrMfa: boolean;
  requiredAcrValues: string[];
  encryptionKey: Buffer;
  products: Map<string, ProductOAuthTargets>;
}

const clientIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const clientSecretSchema = z.string().regex(/^[a-zA-Z0-9_+./=~-]{16,256}$/);
const poolPattern = /^[a-z]{2}(?:-[a-z0-9]+)+-\d_[a-zA-Z0-9]+$/;
const callbackPath = "/api/auth/cognito/callback";

const appClientSchema = z
  .object({
    clientId: clientIdSchema,
    clientSecret: clientSecretSchema,
    redirectUri: z.string().url().max(1024),
    signOutUri: z.string().url().max(1024),
  })
  .strict();

const clientsMapSchema = z.record(
  accessSlugSchema,
  z
    .object({
      web: appClientSchema,
      superadmin: appClientSchema.optional(),
    })
    .strict(),
);

function parseEndpoint(
  raw: string,
  expectedPath: string,
  allowLocal: boolean,
  label: string,
): URL {
  const url = new URL(raw);
  const host = url.hostname.toLowerCase();
  const isLocal =
    allowLocal &&
    url.protocol === "http:" &&
    (["localhost", "127.0.0.1", "[::1]"].includes(host) ||
      host.endsWith(".localhost"));
  if (
    (url.protocol !== "https:" && !isLocal) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== expectedPath
  ) {
    throw new Error(`Invalid ${label}.`);
  }
  return url;
}

function buildTarget(
  app: AccessOAuthApp,
  raw: z.infer<typeof appClientSchema>,
  allowLocal: boolean,
): OAuthClientTarget {
  const redirect = parseEndpoint(
    raw.redirectUri,
    callbackPath,
    allowLocal,
    `${app} redirectUri`,
  );
  const signOut = parseEndpoint(
    raw.signOutUri,
    "/login",
    allowLocal,
    `${app} signOutUri`,
  );
  if (
    redirect.protocol !== signOut.protocol ||
    redirect.hostname !== signOut.hostname
  ) {
    throw new Error(`OAuth ${app} redirectUri and signOutUri must match.`);
  }
  return {
    app,
    clientId: raw.clientId,
    clientSecret: raw.clientSecret,
    redirectUri: redirect.href,
    signOutUri: signOut.href,
    origin: signOut.origin,
  };
}

export function loadAccessOAuthConfig(
  env: NodeJS.ProcessEnv,
): AccessOAuthSettings | null {
  const enabled = env.COGNITO_AUTH_ENABLED;
  if (enabled !== undefined && enabled !== "true" && enabled !== "false") {
    throw new Error("Invalid COGNITO_AUTH_ENABLED.");
  }
  if (enabled !== "true") return null;
  if (env.COGNITO_MFA_POLICY !== "required") {
    throw new Error("COGNITO_MFA_POLICY must be required.");
  }
  if (
    env.COGNITO_REQUIRE_AMR_MFA !== undefined &&
    !["true", "false"].includes(env.COGNITO_REQUIRE_AMR_MFA)
  ) {
    throw new Error("Invalid COGNITO_REQUIRE_AMR_MFA.");
  }
  const poolId = env.COGNITO_USER_POOL_ID?.trim();
  if (!poolId || !poolPattern.test(poolId)) {
    throw new Error("Invalid COGNITO_USER_POOL_ID.");
  }
  const region = poolId.split("_")[0];
  if (!region || (env.COGNITO_REGION && env.COGNITO_REGION !== region)) {
    throw new Error("Invalid COGNITO_REGION.");
  }
  const directFlag = env.COGNITO_DIRECT_LOGIN_ENABLED;
  if (directFlag !== undefined && !["true", "false"].includes(directFlag)) {
    throw new Error("Invalid COGNITO_DIRECT_LOGIN_ENABLED.");
  }
  const allowLocal = env.NODE_ENV !== "production";
  const managed = parseEndpoint(
    env.COGNITO_MANAGED_LOGIN_URL ?? "",
    "/",
    allowLocal && env.NODE_ENV === "test",
    "COGNITO_MANAGED_LOGIN_URL",
  );
  let issuer = `https://cognito-idp.${region}.amazonaws.com/${poolId}`;
  if (env.COGNITO_TEST_ISSUER !== undefined) {
    if (env.NODE_ENV !== "test" || managed.protocol !== "http:") {
      throw new Error("Invalid COGNITO_TEST_ISSUER.");
    }
    const fixtureIssuer = parseEndpoint(
      env.COGNITO_TEST_ISSUER,
      "/",
      true,
      "COGNITO_TEST_ISSUER",
    );
    if (fixtureIssuer.origin !== managed.origin) {
      throw new Error("Invalid COGNITO_TEST_ISSUER.");
    }
    issuer = fixtureIssuer.origin;
  } else if (managed.protocol !== "https:") {
    throw new Error("Invalid COGNITO_MANAGED_LOGIN_URL.");
  }

  const encryptionKey = parseEncryptionKey(env.AUTH_ACCESS_ENCRYPTION_KEY);
  const parsedClients = clientsMapSchema.parse(
    JSON.parse(env.AUTH_ACCESS_OAUTH_CLIENTS_JSON ?? "{}"),
  );
  const entries = Object.entries(parsedClients);
  if (!entries.length) {
    throw new Error(
      "AUTH_ACCESS_OAUTH_CLIENTS_JSON requires at least one product.",
    );
  }
  const products = new Map<string, ProductOAuthTargets>();
  for (const [productKey, targets] of entries) {
    const web = buildTarget("web", targets.web, allowLocal);
    const superadmin = targets.superadmin
      ? buildTarget("superadmin", targets.superadmin, allowLocal)
      : undefined;
    if (
      superadmin &&
      (superadmin.clientId === web.clientId ||
        superadmin.clientSecret === web.clientSecret ||
        superadmin.origin === web.origin)
    ) {
      throw new Error(`Invalid SuperAdmin OAuth config for ${productKey}.`);
    }
    products.set(productKey, { web, superadmin });
  }
  return {
    region,
    poolId,
    directLoginEnabled: directFlag === "true",
    issuer,
    managedOrigin: managed.origin,
    requireAmrMfa: env.COGNITO_REQUIRE_AMR_MFA !== "false",
    requiredAcrValues: parseRequiredAcrValues(env.COGNITO_REQUIRED_ACR_VALUES),
    encryptionKey,
    products,
  };
}
