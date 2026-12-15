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
} from "@repo/schema";
import { createHmac } from "node:crypto";
import { sealValue, unsealValue } from "./access-crypto.util";
import { AccessJwksVerifier } from "./access-jwks.util";
import { verifyDirectTokens } from "./access-direct-tokens.util";
import type {
  AccessOAuthSettings,
  OAuthClientTarget,
} from "./access-oauth-config";

const DIRECT_CHALLENGE_TTL_MS = 10 * 60 * 1000;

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
