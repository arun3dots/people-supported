import {
  ConfirmForgotPasswordCommand,
  ForgotPasswordCommand,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
  RevokeTokenCommand,
  VerifySoftwareTokenCommand,
  type CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import type {
  AccessDirectAuthResult,
  AccessDirectConfirmForgotPassword,
  AccessDirectForgotPassword,
  AccessDirectLogin,
  AccessDirectOk,
  AccessDirectRespond,
  AccessOAuthApp,
  AccessOAuthIdentity,
} from "@repo/schema";
import { AccessJwksVerifier } from "./access-jwks.util";
import {
  loadAccessOAuthConfig,
  type AccessOAuthSettings,
  type OAuthClientTarget,
} from "./access-oauth-config";
import {
  computeSecretHash,
  createDirectCognitoClient,
  handleDirectAuthResponse,
  mapDirectCognitoError,
  unsealDirectChallenge,
} from "./access-direct-auth.util";
import { verifyDirectTokens } from "./access-direct-tokens.util";

const TIMEOUT_MS = 5000;

@Injectable()
export class AccessDirectAuthService {
  private readonly settings: AccessOAuthSettings | null = loadAccessOAuthConfig(
    process.env,
  );
  private readonly client: CognitoIdentityProviderClient | null = this.settings
    ? createDirectCognitoClient(this.settings.region, process.env)
    : null;
  private readonly jwks = new AccessJwksVerifier();

  async login(
    productKey: string,
    input: AccessDirectLogin,
  ): Promise<AccessDirectAuthResult> {
    const { settings, target, client } = this.requireDirectTarget(
      productKey,
      input.app,
    );
    const email = input.email.trim().toLowerCase();
    try {
      const response = await client.send(
        new InitiateAuthCommand({
          AuthFlow: "USER_PASSWORD_AUTH",
          ClientId: target.clientId,
          AuthParameters: {
            USERNAME: email,
            PASSWORD: input.password,
            SECRET_HASH: computeSecretHash(
              email,
              target.clientId,
              target.clientSecret,
            ),
          },
        }),
        { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      return await handleDirectAuthResponse(
        this.jwks,
        settings,
        target,
        client,
        email,
        email,
        response,
        false,
        TIMEOUT_MS,
      );
    } catch (error) {
      mapDirectCognitoError(error);
    }
  }

  async respond(
    productKey: string,
    input: AccessDirectRespond,
  ): Promise<AccessDirectAuthResult> {
    const { settings, target, client } = this.requireDirectTarget(
      productKey,
      input.app,
    );
    const pending = unsealDirectChallenge(
      input.challengeToken,
      input.app,
      settings.encryptionKey,
    );
    const secretHash = computeSecretHash(
      pending.username,
      target.clientId,
      target.clientSecret,
    );
    try {
      if (pending.challengeName === "NEW_PASSWORD_REQUIRED") {
        if (!input.newPassword) {
          throw new BadRequestException("New password is required.");
        }
        const response = await client.send(
          new RespondToAuthChallengeCommand({
            ChallengeName: "NEW_PASSWORD_REQUIRED",
            ClientId: target.clientId,
            Session: pending.session,
            ChallengeResponses: {
              USERNAME: pending.username,
              NEW_PASSWORD: input.newPassword,
              SECRET_HASH: secretHash,
            },
          }),
          { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
        );
        return await handleDirectAuthResponse(
          this.jwks,
          settings,
          target,
          client,
          pending.username,
          pending.email,
          response,
          false,
          TIMEOUT_MS,
        );
      }

      if (!input.code) {
        throw new BadRequestException("6-digit authenticator code is required.");
      }

      if (pending.challengeName === "MFA_SETUP") {
        const verified = await client.send(
          new VerifySoftwareTokenCommand({
            Session: pending.session,
            UserCode: input.code,
            FriendlyDeviceName: "CantraCare Authenticator",
          }),
          { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
        );
        if (verified.Status !== "SUCCESS") {
          throw new BadRequestException("Invalid authenticator code.");
        }
        const response = await client.send(
          new RespondToAuthChallengeCommand({
            ChallengeName: "MFA_SETUP",
            ClientId: target.clientId,
            Session: verified.Session ?? pending.session,
            ChallengeResponses: {
              USERNAME: pending.username,
              SECRET_HASH: secretHash,
            },
          }),
          { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
        );
        return await handleDirectAuthResponse(
          this.jwks,
          settings,
          target,
          client,
          pending.username,
          pending.email,
          response,
          true,
          TIMEOUT_MS,
        );
      }

      const response = await client.send(
        new RespondToAuthChallengeCommand({
          ChallengeName: "SOFTWARE_TOKEN_MFA",
          ClientId: target.clientId,
          Session: pending.session,
          ChallengeResponses: {
            USERNAME: pending.username,
            SOFTWARE_TOKEN_MFA_CODE: input.code,
            SECRET_HASH: secretHash,
          },
        }),
        { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      return await handleDirectAuthResponse(
        this.jwks,
        settings,
        target,
        client,
        pending.username,
        pending.email,
        response,
        true,
        TIMEOUT_MS,
      );
    } catch (error) {
      mapDirectCognitoError(error);
    }
  }

  async forgotPassword(
    productKey: string,
    input: AccessDirectForgotPassword,
  ): Promise<AccessDirectOk> {
    const { target, client } = this.requireDirectTarget(productKey, input.app);
    const email = input.email.trim().toLowerCase();
    try {
      await client.send(
        new ForgotPasswordCommand({
          ClientId: target.clientId,
          Username: email,
          SecretHash: computeSecretHash(
            email,
            target.clientId,
            target.clientSecret,
          ),
        }),
        { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
      );
    } catch (error) {
      if (error instanceof Error && error.name === "UserNotFoundException") {
        return { ok: true };
      }
      mapDirectCognitoError(error);
    }
    return { ok: true };
  }

  async confirmForgotPassword(
    productKey: string,
    input: AccessDirectConfirmForgotPassword,
  ): Promise<AccessDirectOk> {
    const { target, client } = this.requireDirectTarget(productKey, input.app);
    const email = input.email.trim().toLowerCase();
    try {
      await client.send(
        new ConfirmForgotPasswordCommand({
          ClientId: target.clientId,
          Username: email,
          ConfirmationCode: input.code.trim(),
          Password: input.newPassword,
          SecretHash: computeSecretHash(
            email,
            target.clientId,
            target.clientSecret,
          ),
        }),
        { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      return { ok: true };
    } catch (error) {
      mapDirectCognitoError(error);
    }
  }

  async refreshDirect(
    target: OAuthClientTarget,
    rawRefresh: string,
    expectedSubject: string,
    cognitoUsername = expectedSubject,
  ): Promise<AccessOAuthIdentity> {
    const settings = this.settings;
    const client = this.client;
    if (!settings || !client) throw new NotFoundException();
    try {
      const response = await client.send(
        new InitiateAuthCommand({
          AuthFlow: "REFRESH_TOKEN_AUTH",
          ClientId: target.clientId,
          AuthParameters: {
            REFRESH_TOKEN: rawRefresh,
            SECRET_HASH: computeSecretHash(
              cognitoUsername,
              target.clientId,
              target.clientSecret,
            ),
          },
        }),
        { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      const result = response.AuthenticationResult;
      if (
        !result?.IdToken ||
        !result?.AccessToken ||
        (result.RefreshToken && result.RefreshToken === rawRefresh)
      ) {
        throw new UnauthorizedException("Cognito refresh rotation failed.");
      }
      const identity = await verifyDirectTokens(
        this.jwks,
        settings,
        target,
        result,
        {
          mfaCompletedInFlow: true,
          isRefresh: true,
          fallbackRefreshToken: rawRefresh,
        },
      );
      if (identity.subject !== expectedSubject) {
        throw new UnauthorizedException("Cognito refresh rotation failed.");
      }
      return identity;
    } catch (error) {
      mapDirectCognitoError(error);
    }
  }

  async revokeDirect(
    target: OAuthClientTarget,
    rawRefresh: string,
  ): Promise<void> {
    const client = this.client;
    if (!client) return;
    await client
      .send(
        new RevokeTokenCommand({
          Token: rawRefresh,
          ClientId: target.clientId,
          ClientSecret: target.clientSecret,
        }),
        { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
      )
      .catch(() => {});
  }

  private requireDirectTarget(productKey: string, app: AccessOAuthApp) {
    const settings = this.settings;
    const client = this.client;
    if (!settings || !client || !settings.directLoginEnabled) {
      throw new NotFoundException();
    }
    const target = settings.products.get(productKey)?.[app];
    if (!target) throw new NotFoundException();
    return { settings, target, client };
  }
}
