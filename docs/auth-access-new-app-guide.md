# Integrating a New Cantra Product with Auth & Access

Any Cantra product backend can delegate Cognito OAuth, Cognito directory provisioning, and central RBAC/tenant status checks to standalone `apps/auth-access` using `@repo/auth-access-sdk` (`packages/auth-access-sdk`).

## 1. Register product credentials in `apps/auth-access`

In the Auth & Access environment:

- Add your product key (`my-product`) and unique 32-byte base64url service token to `AUTH_ACCESS_SERVICE_TOKENS_JSON`.
- Add `{ "<product>": { "web": { "clientId", "clientSecret", "redirectUri", "signOutUri" } } }` to `AUTH_ACCESS_OAUTH_CLIENTS_JSON` (with optional `"superadmin"`).
- Ensure Cognito settings (`COGNITO_USER_POOL_ID`, `COGNITO_REGION`, `COGNITO_MANAGED_LOGIN_URL`, `AUTH_ACCESS_ENCRYPTION_KEY`) are configured once centrally on `apps/auth-access`.

## 2. Configure the product backend environment

No AWS Cognito client secrets, Managed Login URL, JWKS verification code, or Cognito IAM role are needed on the product backend:

```env
AUTH_ACCESS_URL=https://auth-internal.cantracare.example/
AUTH_ACCESS_PRODUCT=my-product
AUTH_ACCESS_SERVICE_TOKEN=<product-service-token>
AUTH_ACCESS_ENROLLMENT_MODE=all
AUTH_ACCESS_AUTO_SYNC_PRODUCT=true
AUTH_ACCESS_OAUTH_DELEGATED=true
AUTH_ACCESS_PROVISIONING_DELEGATED=true
```

Use `AUTH_ACCESS_ENROLLMENT_MODE=dynamic` instead of `all` if only centrally enrolled tenants should be enforced centrally (with `AUTH_ACCESS_TENANT_CACHE_TTL_MS`, default `30000`). Both modes fail closed if `apps/auth-access` is unreachable.

## 3. Initialize `@repo/auth-access-sdk` and sync permissions

```ts
import { createAuthAccessSdkFromEnv } from "@repo/auth-access-sdk";

const sdk = createAuthAccessSdkFromEnv(process.env, {
  defaultProduct: "my-product",
  requireCognitoAuthFlag: false,
});

// Idempotent on startup (safe to call on every boot)
if (sdk) {
  await sdk.syncProduct({
    permissions: ["records.read", "records.write", "records.approve"],
  });
}
```

## 4. Onboard a new tenant & initial administrator in one call

```ts
const onboarded = await sdk.onboardTenantWithAdmin({
  tenantId,
  roles: [
    { key: "admin", name: "Admin", permissions: ["records.read", "records.write", "records.approve"] },
    { key: "staff", name: "Staff", permissions: ["records.read", "records.write"] },
  ],
  productUserId: adminUser.id,
  email: adminUser.email,
  fullName: adminUser.fullName,
  roleKey: "admin",
  sendInvite: true,
});
```

Store `onboarded.identity.subject` and `onboarded.identity.username` on the local product user record. `onboarded.tenant` creates the tenant + roles, `ensureDirectoryIdentity` provisions/recovers the Cognito account, `bootstrapTenantAdmin` attaches the first `canManage: true` administrator, and `operateDirectory("invite")` sends the invite email.

## 5. Delegate login, authorization checks, and tenant status

- **Login & logout:** Call `sdk.startOAuth({ app: "web", reauthenticate })`, `sdk.exchangeOAuth({ app, state, code, binding })`, `sdk.refreshOAuth({ app, subject, refreshToken })`, and `sdk.revokeOAuth({ app, refreshToken })`.
- **Per-request authorization:** When `await sdk.isEnrolled(tenantId)` is `true`, call `sdk.check({ issuer, subject, tenantId, authenticatedAt })` (using `sdk.config` / Cognito issuer) to get live `permissions` and `canManage`.
- **Staff lifecycle:** Call `sdk.reserveStaff(...)`, `sdk.ensureDirectoryIdentity(...)`, `sdk.completeStaff(...)`, and `sdk.operateDirectory(...)` (`invite` / `disable` / `enable` / `reset-password`).
- **Tenant suspend / resume:** Call `sdk.setTenantStatus(tenantId, enabled)` whenever a tenant is suspended or reactivated.
- **Cross-app & multi-org central invitations:** Use `sdk.createInvitation`, `sdk.listInvitations`, `sdk.revokeInvitation`, and `sdk.acceptInvitation`. When an invited email already owns a confirmed Cognito account from another Cantra organization or application, `acceptInvitation` connects that existing identity to the new product/organization role without resetting their Cognito password (`alreadyConfirmed: true`).
- **PostgreSQL runtime grants:** After running `db:migrate:deploy` for `apps/auth-access`, grant `SELECT, INSERT, UPDATE, DELETE` on `"AccessInvitation"` to the runtime database role.
