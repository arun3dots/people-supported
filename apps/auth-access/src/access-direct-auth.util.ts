import {
  AssociateSoftwareTokenCommand,
  CognitoIdentityProviderClient,
  RespondToAuthChallengeCommand,
  type AuthenticationResultType,
} from "@aws-sdk/client-cognito-identity-provider";
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  accessDirectChallengeNameSchema,
  accessOAuthAppSchema,
  z,
  type AccessDirectAuthResult,
  type AccessDirectChallengeName,
  type AccessOAuthApp,
  type AccessOAuthIdentity,
} from "@repo/schema";
import { createHmac } from "node:crypto";
import { sealValue, unsealValue } from "./access-crypto.util";
import { AccessJwksVerifier } from "./access-jwks.util";
import { verifyCognitoMfaAssurance } from "./access-mfa.util";
import type {
  AccessOAuthSettings,
  OAuthClientTarget,
} from "./access-oauth-config";

const DIRECT_CHALLENGE_TTL_MS = 10 * 60 * 1000;
export const DIRECT_REFRESH_PREFIX = "direct:";

const directChallengePayloadSchema = z
  .object({
    app: accessOAuthAppSchema,
    challengeName: accessDirectChallengeNameSchema,
    username: z.string().min(1).max(256),
    email: z.string().email().max(254),
    session: z.string().min(1).max(8192),
    exp: z.number().int().positive(),
  })
  .strict();

export type DirectChallengePayload = z.infer<
  typeof directChallengePayloadSchema
>;

const baseClaims = z.object({
  sub: z.string().uuid(),
  exp: z.number().int(),
  iat: z.number().int(),
});

const directIdClaimsSchema = baseClaims.extend({
  aud: z.string(),
  token_use: z.literal("id"),
  auth_time: z.number().int().positive(),
  amr: z.array(z.string()).optional(),
  acr: z.string().optional(),
});

const directAccessClaimsSchema = baseClaims.extend({
  client_id: z.string(),
  token_use: z.literal("access"),
  amr: z.array(z.string()).optional(),
  acr: z.string().optional(),
});

export function computeSecretHash(
  username: string,
  clientId: string,
  clientSecret: string,
): string {
  return createHmac("sha256", clientSecret)
    .update(`${username}${clientId}`, "utf8")
    .digest("base64");
}

export function createDirectCognitoClient(
  region: string,
  env: NodeJS.ProcessEnv,
): CognitoIdentityProviderClient {
  const endpoint = env.COGNITO_PROVISIONING_TEST_ENDPOINT?.trim();
  if (endpoint && env.NODE_ENV !== "test") {
    throw new Error("COGNITO_PROVISIONING_TEST_ENDPOINT is test-only.");
  }
  return new CognitoIdentityProviderClient({
    region,
    maxAttempts: 1,
    ...(endpoint
      ? {
          endpoint,
          credentials: { accessKeyId: "test", secretAccessKey: "test" },
        }
      : {}),
  });
}

export function sealDirectChallenge(
  payload: Omit<DirectChallengePayload, "exp">,
  key: Buffer,
): string {
  const withExp: DirectChallengePayload = {
    ...payload,
    exp: Date.now() + DIRECT_CHALLENGE_TTL_MS,
  };
  return sealValue(JSON.stringify(withExp), key);
}

export function unsealDirectChallenge(
  token: string,
  expectedApp: AccessOAuthApp,
  key: Buffer,
): DirectChallengePayload {
  try {
    const parsed = directChallengePayloadSchema.parse(
      JSON.parse(unsealValue(token, key)) as unknown,
    );
    if (parsed.app !== expectedApp || parsed.exp <= Date.now()) {
      throw new UnauthorizedException("Sign-in challenge has expired.");
    }
    return parsed;
  } catch (error) {
    if (error instanceof UnauthorizedException) throw error;
    throw new UnauthorizedException("Invalid sign-in challenge.");
  }
}

export async function verifyDirectTokens(
  jwks: AccessJwksVerifier,
  settings: AccessOAuthSettings,
  target: OAuthClientTarget,
  tokens: { IdToken?: string; AccessToken?: string; RefreshToken?: string },
  options: { mfaCompletedInFlow: boolean; isRefresh?: boolean },
): Promise<AccessOAuthIdentity> {
  if (!tokens.IdToken || !tokens.AccessToken || !tokens.RefreshToken) {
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
      `${DIRECT_REFRESH_PREFIX}${tokens.RefreshToken}`,
      settings.encryptionKey,
    ),
    mfaVerified: assurance.mfaVerified,
  };
}

export function mapDirectCognitoError(error: unknown): never {
  if (error instanceof HttpException) throw error;
  const name = error instanceof Error ? error.name : undefined;
  switch (name) {
    case "NotAuthorizedException":
    case "UserNotFoundException":
      throw new UnauthorizedException("Invalid email or password.");
    case "PasswordResetRequiredException":
      throw new UnauthorizedException(
        "Password reset is required. Please reset your password to continue.",
      );
    case "UserNotConfirmedException":
      throw new UnauthorizedException("Account is not confirmed.");
    case "InvalidPasswordException":
      throw new BadRequestException(
        "Password does not meet security requirements.",
      );
    case "CodeMismatchException":
    case "ExpiredCodeException":
    case "EnableSoftwareTokenMFAException":
      throw new BadRequestException("Invalid or expired verification code.");
    case "InvalidParameterException":
      throw new BadRequestException("Invalid authentication request.");
    case "TooManyRequestsException":
    case "LimitExceededException":
      throw new HttpException(
        "Too many attempts. Please wait a moment and try again.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    default:
      throw new ServiceUnavailableException(
        "Authentication service is temporarily unavailable.",
      );
  }
}

export type DirectSupportedChallenge = AccessDirectChallengeName;

export async function handleDirectAuthResponse(
  jwks: AccessJwksVerifier,
  settings: AccessOAuthSettings,
  target: OAuthClientTarget,
  client: CognitoIdentityProviderClient,
  fallbackUsername: string,
  email: string,
  response: {
    ChallengeName?: string;
    Session?: string;
    ChallengeParameters?: Record<string, string>;
    AuthenticationResult?: AuthenticationResultType;
  },
  mfaCompletedInFlow: boolean,
  timeoutMs = 5000,
): Promise<AccessDirectAuthResult> {
  if (response.AuthenticationResult) {
    const identity = await verifyDirectTokens(
      jwks,
      settings,
      target,
      response.AuthenticationResult,
      { mfaCompletedInFlow },
    );
    return { status: "AUTHENTICATED", identity };
  }
  const username =
    response.ChallengeParameters?.USER_ID_FOR_SRP ?? fallbackUsername;
  if (!response.Session || !response.ChallengeName) {
    throw new UnauthorizedException("Incomplete authentication challenge.");
  }
  if (response.ChallengeName === "SELECT_MFA_TYPE") {
    const next = await client.send(
      new RespondToAuthChallengeCommand({
        ChallengeName: "SELECT_MFA_TYPE",
        ClientId: target.clientId,
        Session: response.Session,
        ChallengeResponses: {
          USERNAME: username,
          ANSWER: "SOFTWARE_TOKEN_MFA",
          SECRET_HASH: computeSecretHash(
            username,
            target.clientId,
            target.clientSecret,
          ),
        },
      }),
      { abortSignal: AbortSignal.timeout(timeoutMs) },
    );
    return handleDirectAuthResponse(
      jwks,
      settings,
      target,
      client,
      username,
      email,
      next,
      mfaCompletedInFlow,
      timeoutMs,
    );
  }
  if (response.ChallengeName === "MFA_SETUP") {
    const assoc = await client.send(
      new AssociateSoftwareTokenCommand({ Session: response.Session }),
      { abortSignal: AbortSignal.timeout(timeoutMs) },
    );
    const nextSession = assoc.Session ?? response.Session;
    if (!assoc.SecretCode || !nextSession) {
      throw new UnauthorizedException("Could not initialize authenticator setup.");
    }
    const otpAuthUri = `otpauth://totp/${encodeURIComponent(`CantraCare:${email}`)}?secret=${assoc.SecretCode}&issuer=CantraCare`;
    return {
      status: "CHALLENGE",
      challenge: "MFA_SETUP",
      challengeToken: sealDirectChallenge(
        {
          app: target.app,
          challengeName: "MFA_SETUP",
          username,
          email,
          session: nextSession,
        },
        settings.encryptionKey,
      ),
      totpSecret: assoc.SecretCode,
      otpAuthUri,
    };
  }
  if (
    response.ChallengeName === "NEW_PASSWORD_REQUIRED" ||
    response.ChallengeName === "SOFTWARE_TOKEN_MFA"
  ) {
    return {
      status: "CHALLENGE",
      challenge: response.ChallengeName,
      challengeToken: sealDirectChallenge(
        {
          app: target.app,
          challengeName: response.ChallengeName,
          username,
          email,
          session: response.Session,
        },
        settings.encryptionKey,
      ),
    };
  }
  throw new UnauthorizedException("Unsupported authentication challenge.");
}
