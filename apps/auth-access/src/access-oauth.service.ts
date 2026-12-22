import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  z,
  type AccessOAuthApp,
  type AccessOAuthExchange,
  type AccessOAuthIdentity,
  type AccessOAuthRefresh,
  type AccessOAuthRevoke,
  type AccessOAuthRevokeResult,
  type AccessOAuthStart,
  type AccessOAuthStartResult,
} from "@repo/schema";
import { createHash } from "node:crypto";
import {
  randomSecret,
  sealValue,
  sha256Base64Url,
  unsealValue,
} from "./access-crypto.util";
import { AccessJwksVerifier } from "./access-jwks.util";
import {
  AccessMfaAssuranceException,
  verifyCognitoMfaAssurance,
} from "./access-mfa.util";
import { AccessDirectAuthService } from "./access-direct-auth.service";
import { decodeDirectRefreshToken } from "./access-direct-tokens.util";
import {
  loadAccessOAuthConfig,
  type OAuthClientTarget,
} from "./access-oauth-config";
import { AccessStore } from "./access-store";

const LOGIN_ATTEMPT_TTL_MS = 10 * 60 * 1000;
const tokenSchema = z.string().min(1).max(16384);
const tokenResponseSchema = z.object({
  token_type: z.literal("Bearer"),
  id_token: tokenSchema,
  access_token: tokenSchema,
  refresh_token: tokenSchema,
});
const baseClaims = z.object({
  sub: z.string().uuid(),
  exp: z.number().int(),
  iat: z.number().int(),
});
const idClaimsSchema = baseClaims.extend({
  aud: z.string(),
  token_use: z.literal("id"),
  nonce: z.string().optional(),
  auth_time: z.number().int().positive(),
  at_hash: z.string().optional(),
  email: z.string().email().optional(),
  email_verified: z.boolean().optional(),
  amr: z.array(z.string()).optional(),
  acr: z.string().optional(),
});
const accessClaimsSchema = baseClaims.extend({
  client_id: z.string(),
  token_use: z.literal("access"),
  amr: z.array(z.string()).optional(),
  acr: z.string().optional(),
});

@Injectable()
export class AccessOAuthService {
  private readonly settings = loadAccessOAuthConfig(process.env);
  private readonly jwks = new AccessJwksVerifier();

  constructor(
    private readonly store: AccessStore,
    private readonly direct: AccessDirectAuthService,
  ) {}

  async start(
    productKey: string,
    input: AccessOAuthStart,
  ): Promise<AccessOAuthStartResult> {
    const { settings, target } = this.resolveTarget(productKey, input.app);
    const state = randomSecret();
    const nonce = randomSecret();
    const verifier = randomSecret();
    const binding = randomSecret();
    await this.store.storeLoginAttempt({
      stateHash: sha256Base64Url(state),
      productKey,
      appKey: input.app,
      bindingHash: sha256Base64Url(binding),
      nonceHash: sha256Base64Url(nonce),
      sealedVerifier: sealValue(verifier, settings.encryptionKey),
      expiresAt: new Date(Date.now() + LOGIN_ATTEMPT_TTL_MS),
    });
    const url = new URL("/oauth2/authorize", settings.managedOrigin);
    const params = new URLSearchParams({
      client_id: target.clientId,
      redirect_uri: target.redirectUri,
      response_type: "code",
      scope: "openid",
      state,
      nonce,
      code_challenge_method: "S256",
      code_challenge: sha256Base64Url(verifier),
    });
    if (settings.requiredAcrValues.length > 0) {
      params.set("acr_values", settings.requiredAcrValues.join(" "));
    }
    if (input.reauthenticate) params.set("prompt", "login");
    url.search = params.toString();
    return { url: url.href, binding };
  }

  async exchange(
    productKey: string,
    input: AccessOAuthExchange,
  ): Promise<AccessOAuthIdentity> {
    const { settings, target } = this.resolveTarget(productKey, input.app);
    const attempt = await this.store.consumeLoginAttempt({
      stateHash: sha256Base64Url(input.state),
      productKey,
      appKey: input.app,
      bindingHash: sha256Base64Url(input.binding),
    });
    if (!attempt) {
      throw new UnauthorizedException("Invalid Cognito callback.");
    }
    const verifier = unsealValue(attempt.sealedVerifier, settings.encryptionKey);
    const exchanged = await this.exchangeTokens(
      {
        grant_type: "authorization_code",
        code: input.code,
        redirect_uri: target.redirectUri,
        code_verifier: verifier,
      },
      target,
      attempt.nonceHash,
    );
    return {
      subject: exchanged.subject,
      authenticatedAt: exchanged.authenticatedAt.toISOString(),
      refreshToken: sealValue(exchanged.refreshToken, settings.encryptionKey),
      mfaVerified: exchanged.mfaVerified,
      ...(exchanged.email ? { email: exchanged.email } : {}),
      ...(exchanged.emailVerified !== undefined
        ? { emailVerified: exchanged.emailVerified }
        : {}),
    };
  }

  async refresh(
    productKey: string,
    input: AccessOAuthRefresh,
  ): Promise<AccessOAuthIdentity> {
    const { settings, target } = this.resolveTarget(productKey, input.app);
    const currentRefresh = unsealValue(
      input.refreshToken,
      settings.encryptionKey,
    );
    const direct = decodeDirectRefreshToken(currentRefresh, input.subject);
    if (direct) {
      return this.direct.refreshDirect(
        target,
        direct.refreshToken,
        input.subject,
        direct.username,
      );
    }
    const next = await this.exchangeTokens(
      {
        grant_type: "refresh_token",
        refresh_token: currentRefresh,
      },
      target,
    );
    if (next.subject !== input.subject || next.refreshToken === currentRefresh) {
      throw new UnauthorizedException("Cognito refresh rotation failed.");
    }
    return {
      subject: next.subject,
      authenticatedAt: next.authenticatedAt.toISOString(),
      refreshToken: sealValue(next.refreshToken, settings.encryptionKey),
      mfaVerified: next.mfaVerified,
      ...(next.email ? { email: next.email } : {}),
      ...(next.emailVerified !== undefined
        ? { emailVerified: next.emailVerified }
        : {}),
    };
  }

  async revoke(
    productKey: string,
    input: AccessOAuthRevoke,
  ): Promise<AccessOAuthRevokeResult> {
    const { settings, target } = this.resolveTarget(productKey, input.app);
    let isDirect = false;
    if (input.refreshToken) {
      try {
        const unsealed = unsealValue(
          input.refreshToken,
          settings.encryptionKey,
        );
        const direct = decodeDirectRefreshToken(unsealed, "");
        if (direct) {
          isDirect = true;
          await this.direct.revokeDirect(target, direct.refreshToken);
        } else {
          await this.providerRequest(
            "/oauth2/revoke",
            { token: unsealed },
            target,
          );
        }
      } catch {
        // Keep logout idempotent if provider revocation fails or token is stale.
      }
    }
    if (isDirect || settings.directLoginEnabled) {
      return { signOutUrl: target.signOutUri };
    }
    const url = new URL("/logout", settings.managedOrigin);
    url.search = new URLSearchParams({
      client_id: target.clientId,
      logout_uri: target.signOutUri,
    }).toString();
    return { signOutUrl: url.href };
  }

  private resolveTarget(productKey: string, app: AccessOAuthApp) {
    const settings = this.settings;
    if (!settings) throw new NotFoundException();
    const target = settings.products.get(productKey)?.[app];
    if (!target) throw new NotFoundException();
    return { settings, target };
  }

  private async providerRequest(
    path: string,
    form: Record<string, string>,
    target: OAuthClientTarget,
  ) {
    const settings = this.settings!;
    const basic = Buffer.from(
      `${target.clientId}:${target.clientSecret}`,
    ).toString("base64");
    let response: Response;
    try {
      response = await fetch(new URL(path, settings.managedOrigin), {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ ...form, client_id: target.clientId }),
      });
    } catch {
      throw new ServiceUnavailableException("Cognito is temporarily unavailable.");
    }
    if (response.status === 429 || response.status >= 500) {
      throw new ServiceUnavailableException("Cognito is temporarily unavailable.");
    }
    if (!response.ok) {
      throw new UnauthorizedException("Cognito rejected the request.");
    }
    return response;
  }

  private async exchangeTokens(
    form: Record<string, string>,
    target: OAuthClientTarget,
    nonceHash?: string,
  ) {
    const response = await this.providerRequest("/oauth2/token", form, target);
    const settings = this.settings!;
    try {
      const tokens = tokenResponseSchema.parse(await response.json());
      const [id, access] = await Promise.all([
        this.jwks
          .verifyRs256(tokens.id_token, settings.issuer)
          .then((v) => idClaimsSchema.parse(v)),
        this.jwks
          .verifyRs256(tokens.access_token, settings.issuer)
          .then((v) => accessClaimsSchema.parse(v)),
      ]);
      const now = Math.floor(Date.now() / 1000);
      if (
        id.aud !== target.clientId ||
        access.client_id !== target.clientId ||
        id.sub !== access.sub ||
        id.auth_time > id.iat ||
        id.iat > now + 30 ||
        access.iat > now + 30 ||
        (nonceHash !== undefined &&
          (!id.nonce || sha256Base64Url(id.nonce) !== nonceHash)) ||
        (id.at_hash !== undefined &&
          id.at_hash !==
            createHash("sha256")
              .update(tokens.access_token)
              .digest()
              .subarray(0, 16)
              .toString("base64url"))
      ) {
        throw new UnauthorizedException("Invalid Cognito response.");
      }
      const assurance = verifyCognitoMfaAssurance(id, access, {
        requireExplicitEvidence:
          settings.requireAmrMfa || target.app === "superadmin",
        requiredAcrValues: settings.requiredAcrValues,
      });
      return {
        subject: id.sub,
        authenticatedAt: new Date(id.auth_time * 1000),
        refreshToken: tokens.refresh_token,
        mfaVerified: assurance.mfaVerified,
        ...(id.email ? { email: id.email.trim().toLowerCase() } : {}),
        ...(id.email_verified !== undefined
          ? { emailVerified: id.email_verified }
          : {}),
      };
    } catch (error) {
      if (
        error instanceof ServiceUnavailableException ||
        error instanceof AccessMfaAssuranceException
      ) {
        throw error;
      }
      throw new UnauthorizedException("Invalid Cognito response.");
    }
  }
}
