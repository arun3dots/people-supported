import { UnauthorizedException } from "@nestjs/common";
import { z, type AccessOAuthIdentity } from "@repo/schema";
import { sealValue } from "./access-crypto.util";
import { AccessJwksVerifier } from "./access-jwks.util";
import { verifyCognitoMfaAssurance } from "./access-mfa.util";
import type {
  AccessOAuthSettings,
  OAuthClientTarget,
} from "./access-oauth-config";

export const DIRECT_REFRESH_PREFIX = "direct:";
export const DIRECT_REFRESH_V2_PREFIX = "direct2:";

const baseClaims = z.object({
  sub: z.string().uuid(),
  exp: z.number().int(),
  iat: z.number().int(),
});

const directIdClaimsSchema = baseClaims.extend({
  aud: z.string(),
  token_use: z.literal("id"),
  auth_time: z.number().int().positive(),
  "cognito:username": z.string().min(1).max(256).optional(),
  email: z.string().email().optional(),
  email_verified: z.boolean().optional(),
  amr: z.array(z.string()).optional(),
  acr: z.string().optional(),
});

const directAccessClaimsSchema = baseClaims.extend({
  client_id: z.string(),
  token_use: z.literal("access"),
  amr: z.array(z.string()).optional(),
  acr: z.string().optional(),
});

export function encodeDirectRefreshToken(
  refreshToken: string,
  username: string,
): string {
  return `${DIRECT_REFRESH_V2_PREFIX}${JSON.stringify({ r: refreshToken, u: username })}`;
}

export function decodeDirectRefreshToken(
  unsealed: string,
  fallbackUsername: string,
): { refreshToken: string; username: string } | null {
  if (unsealed.startsWith(DIRECT_REFRESH_V2_PREFIX)) {
    try {
      const parsed = JSON.parse(
        unsealed.slice(DIRECT_REFRESH_V2_PREFIX.length),
      ) as { r?: unknown; u?: unknown };
      if (
        typeof parsed?.r === "string" &&
        parsed.r.length > 0 &&
        typeof parsed?.u === "string" &&
        parsed.u.length > 0
      ) {
        return { refreshToken: parsed.r, username: parsed.u };
      }
    } catch {
      return null;
    }
    return null;
  }
  if (unsealed.startsWith(DIRECT_REFRESH_PREFIX)) {
    const refreshToken = unsealed.slice(DIRECT_REFRESH_PREFIX.length);
    return refreshToken
      ? { refreshToken, username: fallbackUsername }
      : null;
  }
  return null;
}

export async function verifyDirectTokens(
  jwks: AccessJwksVerifier,
  settings: AccessOAuthSettings,
  target: OAuthClientTarget,
  tokens: { IdToken?: string; AccessToken?: string; RefreshToken?: string },
  options: {
    mfaCompletedInFlow: boolean;
    isRefresh?: boolean;
    fallbackRefreshToken?: string;
  },
): Promise<AccessOAuthIdentity> {
  const effectiveRefresh =
    tokens.RefreshToken ??
    (options.isRefresh ? options.fallbackRefreshToken : undefined);
  if (!tokens.IdToken || !tokens.AccessToken || !effectiveRefresh) {
    throw new UnauthorizedException("Incomplete Cognito token response.");
  }
  const [id, access] = await Promise.all([
    jwks
      .verifyRs256(tokens.IdToken, settings.issuer)
      .then((v) => directIdClaimsSchema.parse(v)),
    jwks
      .verifyRs256(tokens.AccessToken, settings.issuer)
      .then((v) => directAccessClaimsSchema.parse(v)),
  ]);
  const now = Math.floor(Date.now() / 1000);
  if (
    id.aud !== target.clientId ||
    access.client_id !== target.clientId ||
    id.sub !== access.sub ||
    id.auth_time > id.iat ||
    id.iat > now + 30 ||
    access.iat > now + 30
  ) {
    throw new UnauthorizedException("Invalid Cognito response.");
  }
  // Reject 1FA tokens returned without an MFA challenge unless explicit MFA proof is present.
  const assurance = verifyCognitoMfaAssurance(id, access, {
    requireExplicitEvidence: !options.isRefresh && !options.mfaCompletedInFlow,
    requiredAcrValues: settings.requiredAcrValues,
  });
  return {
    subject: id.sub,
    authenticatedAt: new Date(id.auth_time * 1000).toISOString(),
    refreshToken: sealValue(
      encodeDirectRefreshToken(
        effectiveRefresh,
        id["cognito:username"] ?? id.sub,
      ),
      settings.encryptionKey,
    ),
    mfaVerified: assurance.mfaVerified,
    ...(id.email ? { email: id.email.trim().toLowerCase() } : {}),
    ...(id.email_verified !== undefined
      ? { emailVerified: id.email_verified }
      : {}),
  };
}
