import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  AdminCreateUserCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminGetUserCommand,
  AdminResetUserPasswordCommand,
  AdminSetUserMFAPreferenceCommand,
  AdminUserGlobalSignOutCommand,
  CognitoIdentityProviderClient,
  type AttributeType,
} from "@aws-sdk/client-cognito-identity-provider";
import type {
  AccessDirectoryEnsure,
  AccessDirectoryIdentity,
  AccessDirectoryOperate,
  AccessDirectoryOperateResult,
} from "@repo/schema";
import { randomBytes } from "node:crypto";
import { devNull } from "node:os";

const marker = "custom:cantra_provision_id";
const poolPattern = /^[a-z]{2}(?:-[a-z0-9]+)+-\d_[a-zA-Z0-9]+$/;
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const temporaryPassword = () => `${randomBytes(72).toString("base64url")}Aa1!`;
const errorName = (error: unknown) =>
  error instanceof Error ? error.name : undefined;

function parseTestEndpoint(env: NodeJS.ProcessEnv): string | undefined {
  const raw = env.COGNITO_PROVISIONING_TEST_ENDPOINT?.trim();
  if (!raw) return undefined;
  if (env.NODE_ENV !== "test") {
    throw new Error("COGNITO_PROVISIONING_TEST_ENDPOINT is test-only.");
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid COGNITO_PROVISIONING_TEST_ENDPOINT.");
  }
  if (
    url.protocol !== "http:" ||
    url.hostname !== "127.0.0.1" ||
    !url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new Error("Invalid COGNITO_PROVISIONING_TEST_ENDPOINT.");
  }
  return url.origin;
}

@Injectable()
export class AccessCognitoDirectory {
  private readonly enabled: boolean;
  private readonly poolId?: string;
  private readonly mode?: string;
  private readonly client?: CognitoIdentityProviderClient;

  constructor() {
    const flag = process.env.COGNITO_PROVISIONING_ENABLED;
    if (flag !== undefined && flag !== "true" && flag !== "false") {
      throw new Error("Invalid COGNITO_PROVISIONING_ENABLED.");
    }
    this.enabled = flag === "true";
    if (!this.enabled) return;

    const poolId = process.env.COGNITO_USER_POOL_ID?.trim();
    if (!poolId || !poolPattern.test(poolId)) {
      throw new Error("Invalid COGNITO_USER_POOL_ID.");
    }
    const region = poolId.split("_")[0];
    if (
      (process.env.COGNITO_REGION && process.env.COGNITO_REGION !== region) ||
      region !== "eu-north-1"
    ) {
      throw new Error("Cognito provisioning requires eu-north-1.");
    }
    const mode = process.env.COGNITO_PROVISIONING_USERNAME_MODE;
    if (!["email", "alias"].includes(mode ?? "")) {
      throw new Error("Invalid COGNITO_PROVISIONING_USERNAME_MODE.");
    }

    const testEndpoint = parseTestEndpoint(process.env);
    if (!testEndpoint && process.env.NODE_ENV === "production") {
      this.assertRoleCredentials();
    }

    this.poolId = poolId;
    this.mode = mode;
    this.client = new CognitoIdentityProviderClient({
      region,
      maxAttempts: 1,
      ...(testEndpoint
        ? {
            endpoint: testEndpoint,
            credentials: { accessKeyId: "test", secretAccessKey: "test" },
          }
        : {}),
    });
  }

  async findSubjectByEmail(email: string): Promise<string | null> {
    if (!this.enabled || !this.poolId || !this.client || this.mode !== "email") {
      return null;
    }
    const normalized = email.trim().toLowerCase();
    const remote = await this.get(this.poolId, this.client, normalized);
    if (!remote) return null;
    const values = new Map(
      remote.UserAttributes?.map(({ Name, Value }) => [Name, Value]),
    );
    const subject = values.get("sub");
    if (
      !subject ||
      !uuidPattern.test(subject) ||
      values.get("email")?.toLowerCase() !== normalized ||
      values.get("email_verified") !== "true"
    ) {
      return null;
    }
    return subject;
  }

  async ensureIdentity(
    productKey: string,
    input: AccessDirectoryEnsure,
  ): Promise<AccessDirectoryIdentity> {
    const { poolId, client } = this.requireDirectory();
    const email = input.email.trim().toLowerCase();
    const prefix = productKey === "supported-living" ? "cantra-sl" : `cantra-${productKey}`;
    const username =
      this.mode === "email" ? email : `${prefix}-${input.productUserId}`;
    const existing = await this.get(poolId, client, username);
    if (existing) {
      return {
        ...this.owned(input, email, existing.Username, existing.UserAttributes, existing.UserStatus),
        existing: true,
        confirmed: existing.UserStatus === "CONFIRMED",
      };
    }
    try {
      const result = await client.send(
        new AdminCreateUserCommand({
          UserPoolId: poolId,
          Username: username,
          MessageAction: "SUPPRESS",
          ForceAliasCreation: false,
          DesiredDeliveryMediums: ["EMAIL"],
          TemporaryPassword: temporaryPassword(),
          UserAttributes: [
            { Name: "email", Value: email },
            { Name: "email_verified", Value: "true" },
            { Name: "name", Value: input.fullName },
            { Name: marker, Value: input.productUserId },
          ],
        }),
        { abortSignal: AbortSignal.timeout(4500) },
      );
      return {
        ...this.owned(input, email, result.User?.Username, result.User?.Attributes, result.User?.UserStatus, true),
        existing: false,
        confirmed: false,
      };
    } catch (error) {
      if (error instanceof ConflictException || errorName(error) === "AliasExistsException") {
        throw new ConflictException("Cognito identity conflicts with this reservation.");
      }
      if (errorName(error) === "UsernameExistsException") {
        const recovered = await this.get(poolId, client, username);
        if (recovered) {
          return {
            ...this.owned(input, email, recovered.Username, recovered.UserAttributes, recovered.UserStatus),
            existing: true,
            confirmed: recovered.UserStatus === "CONFIRMED",
          };
        }
      }
      throw new ServiceUnavailableException(
        "Cognito identity creation could not be confirmed.",
      );
    }
  }

  async operate(
    input: AccessDirectoryOperate,
  ): Promise<AccessDirectoryOperateResult> {
    const { poolId, client } = this.requireDirectory();
    const email = input.email.trim().toLowerCase();
    const remote = await this.get(poolId, client, input.providerUsername);
    if (!remote)
      throw new ConflictException("Cognito identity is unavailable.");
    this.owned(input, email, remote.Username, remote.UserAttributes, remote.UserStatus);
    if (input.operation === "invite" && remote.UserStatus === "CONFIRMED") {
      return { ok: true, alreadyConfirmed: true };
    }
    if (
      input.operation === "invite" &&
      remote.UserStatus !== "FORCE_CHANGE_PASSWORD"
    ) {
      throw new ConflictException(
        "Use password recovery for an account that has already completed its invitation.",
      );
    }
    const base = { UserPoolId: poolId, Username: input.providerUsername };
    const request = { abortSignal: AbortSignal.timeout(4500) };
    try {
      switch (input.operation) {
        case "invite":
          await client.send(
            new AdminCreateUserCommand({
              ...base,
              Username:
                this.mode === "email" ? email : input.providerUsername,
              MessageAction: "RESEND",
              TemporaryPassword: temporaryPassword(),
              DesiredDeliveryMediums: ["EMAIL"],
              ForceAliasCreation: false,
            }),
            request,
          );
          return { ok: true, alreadyConfirmed: false };
        case "disable":
          await client.send(new AdminDisableUserCommand(base), request);
          return { ok: true };
        case "enable":
          await client.send(new AdminEnableUserCommand(base), request);
          return { ok: true };
        case "reset-password":
          await client.send(new AdminResetUserPasswordCommand(base), request);
          return { ok: true };
        case "reset-mfa":
          await client.send(
            new AdminSetUserMFAPreferenceCommand({
              ...base,
              SoftwareTokenMfaSettings: {
                Enabled: false,
                PreferredMfa: false,
              },
            }),
            request,
          );
          await client.send(new AdminUserGlobalSignOutCommand(base), request);
          return { ok: true };
      }
    } catch {
      throw new ServiceUnavailableException(
        "Cognito account operation could not be confirmed.",
      );
    }
  }

  private requireDirectory() {
    if (!this.enabled || !this.poolId || !this.client) {
      throw new ServiceUnavailableException(
        "Cognito provisioning is disabled in Auth & Access.",
      );
    }
    return { poolId: this.poolId, client: this.client };
  }

  private async get(
    poolId: string,
    client: CognitoIdentityProviderClient,
    username: string,
  ) {
    try {
      return await client.send(
        new AdminGetUserCommand({ UserPoolId: poolId, Username: username }),
        { abortSignal: AbortSignal.timeout(4500) },
      );
    } catch (error) {
      if (errorName(error) === "UserNotFoundException") return null;
      throw new ServiceUnavailableException("Cognito identity lookup failed.");
    }
  }

  private owned(
    input: {
      productUserId: string;
      subject?: string | null;
      providerUsername?: string | null;
    },
    email: string,
    username?: string,
    attributes?: AttributeType[],
    userStatus?: string,
    requireExactMarker = false,
  ): AccessDirectoryIdentity {
    const values = new Map(attributes?.map(({ Name, Value }) => [Name, Value]));
    const subject = values.get("sub");
    const markerValue = values.get(marker);
    const trustedIdentity = requireExactMarker
      ? markerValue === input.productUserId
      : markerValue === input.productUserId ||
        Boolean(markerValue) ||
        userStatus === "CONFIRMED";
    if (
      !username ||
      !subject ||
      !uuidPattern.test(subject) ||
      !trustedIdentity ||
      values.get("email")?.toLowerCase() !== email ||
      values.get("email_verified") !== "true" ||
      (input.subject && subject !== input.subject) ||
      (input.providerUsername && username !== input.providerUsername)
    ) {
      throw new ConflictException(
        "Cognito identity conflicts with this reservation.",
      );
    }
    return { username, subject };
  }

  private assertRoleCredentials() {
    const conflicting = [
      "AWS_ACCESS_KEY_ID",
      "AWS_SECRET_ACCESS_KEY",
      "AWS_SESSION_TOKEN",
      "AWS_PROFILE",
      "AWS_DEFAULT_PROFILE",
      "AWS_ROLE_ARN",
      "AWS_WEB_IDENTITY_TOKEN_FILE",
      "AWS_CONTAINER_CREDENTIALS_RELATIVE_URI",
      "AWS_CONTAINER_CREDENTIALS_FULL_URI",
      "AWS_EC2_METADATA_SERVICE_ENDPOINT",
    ];
    if (
      conflicting.some((key) => Boolean(process.env[key])) ||
      process.env.AWS_CONFIG_FILE !== devNull ||
      process.env.AWS_SHARED_CREDENTIALS_FILE !== devNull ||
      process.env.AWS_EC2_METADATA_DISABLED === "true"
    ) {
      throw new Error(
        "Cognito provisioning requires EC2 role credentials with shared AWS config files disabled.",
      );
    }
  }
}
