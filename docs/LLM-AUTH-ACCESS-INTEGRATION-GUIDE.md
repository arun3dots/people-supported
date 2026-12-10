# Cantra Auth & Access + Cognito Integration Guide (LLM Implementation Spec)

> **Purpose:** Drop this file into the separate **Care Home** monorepo (`backend`, `web`, `superadmin`, `mobile`) and instruct your coding LLM to follow it to replace the existing legacy authentication module with Cantra's central **Auth & Access** service (`auth-access`) backed by **AWS Cognito**.

---

## 1. Architecture & Boundaries (Non-Negotiable)

| Layer | Responsibility |
|---|---|
| **AWS Cognito User Pool** | Global user identity (`sub` UUID), password, TOTP MFA, password recovery. One account per human across all Cantra apps & organizations. |
| **Central `auth-access` Service** | **Only** service holding Cognito App Client secrets & IAM credentials. Owns roles/permissions per `(productKey, tenantId, userId)`, central cross-app invitations, and direct Cognito calls. |
| **Care Home Backend** | Zero AWS Cognito SDK or client secrets. Delegates auth, refresh rotations, directory ops, and RBAC `check` calls to `auth-access` over HTTPS; issues Care Home's own RS256 session JWTs & `CognitoSession` records. |
| **Web & SuperAdmin Frontends** | Native UI (`email/password`, `NEW_PASSWORD_REQUIRED`, `MFA_SETUP` QR + TOTP, `SOFTWARE_TOKEN_MFA`, forgot password). **Zero** redirect to AWS Hosted UI. Tokens live **only** in `HttpOnly` cookies (never `localStorage`/`sessionStorage`). |
| **Mobile App** | Calls mobile-specific backend routes using native UI screens and stores tokens **only** in secure device storage (`expo-secure-store` / Keychain / Keystore), sent via `Authorization: Bearer`. |

---

## 2. Ops Prerequisites (Configured on `auth-access` & Cognito)

Before live testing, confirm Ops has configured the following on AWS & `auth-access`:
1. **AWS Cognito App Clients** (`web`, plus separate `superadmin` client if SuperAdmin uses Cognito): enable **`ALLOW_USER_PASSWORD_AUTH`**, **`ALLOW_REFRESH_TOKEN_AUTH`**, and **Refresh Token Rotation**.
2. **`auth-access/.env`:**
   - Add `"care-home": "<43-128_char_base64url_secret>"` to `AUTH_ACCESS_SERVICE_TOKENS_JSON`.
   - Add `"care-home": { "web": { "clientId", "clientSecret", "redirectUri", "signOutUri" }, "superadmin": { ... } }` to `AUTH_ACCESS_OAUTH_CLIENTS_JSON` (`redirectUri` ends in `/api/auth/cognito/callback`; `signOutUri` ends in `/login`; `web` and `superadmin` must have distinct origins & client IDs).
   - `COGNITO_DIRECT_LOGIN_ENABLED=true`, `COGNITO_MFA_POLICY=required`.
3. **Care Home Env Vars:**
   - **Backend:**
     - `AUTH_ACCESS_URL=https://<auth-access-host>/` (origin only; set `NODE_EXTRA_CA_CERTS` if internal CA TLS is used)
     - `AUTH_ACCESS_PRODUCT=care-home`
     - `AUTH_ACCESS_SERVICE_TOKEN=<matching_token>`
     - `AUTH_ACCESS_ENROLLMENT_MODE=dynamic` (or `all`)
     - `COGNITO_ISSUER=https://cognito-idp.<region>.amazonaws.com/<poolId>`
     - `COGNITO_DIRECT_LOGIN_ENABLED=true`
     - `COGNITO_APP_PRIVATE_KEY_B64` / `COGNITO_APP_PUBLIC_KEY_B64` (dedicated RSA >= 2048-bit keypair for Care Home RS256 session JWTs)
     - `ENCRYPTION_KEY=<64-hex-char 32-byte key>` (AES-256-GCM sealing of `CognitoSession.sealedCredentials`)
     - `COGNITO_CALLBACK_URL=https://<care-home-web>/api/auth/cognito/callback` & `COGNITO_SIGN_OUT_URL=https://<care-home-web>/login` (plus `COGNITO_SUPERADMIN_*` equivalents)
   - **Web & SuperAdmin:** `COGNITO_AUTH_ENABLED=true`, `COGNITO_DIRECT_LOGIN_ENABLED=true`, `COGNITO_APP_PUBLIC_KEY_B64`, `LEGACY_AUTH_ENABLED=false` (once cut over).

---

## 3. Central `auth-access` HTTP API Contract

Every request hits `${AUTH_ACCESS_URL}/internal/access/${productKey}/...` with headers:
- `Authorization: Bearer <AUTH_ACCESS_SERVICE_TOKEN>`
- `Content-Type: application/json`

**Strict validation rules:**
- `product` / `roleKey` slugs: `/^[a-z][a-z0-9-]{0,62}$/`
- `app`: `"web" | "superadmin"`
- Permission strings: `/^[a-zA-Z][a-zA-Z0-9]*\.[a-zA-Z][a-zA-Z0-9]*$/` (e.g. `medication.read`)
- 6-digit TOTP `code`: `/^\d{6}$/`
- Never inspect/mutate `challengeToken` or sealed `refreshToken` returned by `auth-access`; treat both as opaque strings.

### 3a. Native Direct Auth & Token Lifecycle
| Endpoint | Request JSON | Success Response JSON |
|---|---|---|
| `POST direct/login` | `{ app, email, password }` | `AUTHENTICATED` or `CHALLENGE` (below) |
| `POST direct/respond` | `{ app, challengeToken, newPassword?, code? }` | `AUTHENTICATED` or `CHALLENGE` |
| `POST direct/forgot-password` | `{ app, email }` | `{ ok: true }` |
| `POST direct/confirm-forgot-password` | `{ app, email, code, newPassword }` | `{ ok: true }` |
| `POST oauth/refresh` | `{ app, subject, refreshToken }` | `{ subject, authenticatedAt, refreshToken, mfaVerified: true }` |
| `POST oauth/revoke` | `{ app, refreshToken? }` | `{ signOutUrl }` (returns local `/login` when direct login is active) |

- **`AUTHENTICATED` result:** `{ status: "AUTHENTICATED", identity: { subject, authenticatedAt, refreshToken, mfaVerified: true } }`
- **`CHALLENGE` result:** `{ status: "CHALLENGE", challenge: "NEW_PASSWORD_REQUIRED" | "MFA_SETUP" | "SOFTWARE_TOKEN_MFA", challengeToken, totpSecret?, otpAuthUri? }`
- Error statuses: `400` invalid password/code, `401` bad credentials / expired challenge / missing MFA, `429` throttled, `503` Cognito unavailable.

### 3b. Product Sync, Tenant Onboarding, & RBAC
| Endpoint | Request JSON | Response / Behavior |
|---|---|---|
| `POST product/sync` | `{ issuer?, permissions: string[] }` | Call on backend boot (idempotent). Registers product & permission catalog. |
| `GET tenants` | *(none)* | `{ product, issuer, permissions, tenants: [{ tenantId, enabled }] }` |
| `POST tenants/enroll` | `{ tenantId, roles: [{ key, name, permissions }], users: [] }` | Enrolls org + initial roles. Throws `409` if already enrolled. |
| `POST tenants/:tenantId/bootstrap-admin` | `{ subject, name?, roleKey }` | Creates `AccessUser` + `AccessMembership(canManage: true)`. Throws `409` if admin already exists. |
| `POST tenants/:tenantId/status` | `{ enabled: boolean }` | Syncs org suspension / reactivation (`false` blocks all org checks). |
| `POST check` | `actor = { issuer, subject, tenantId, authenticatedAt }` | `{ permissions: string[], canManage: boolean }` (`403` if disabled/revoked). |
| `POST console` | `actor` | Returns roles & members for admin Access Console (`canManage` required). |
| `POST roles` / `POST roles/:key` | `{ actor, role }` | Create/update custom role (requires `version` on update). |
| `POST members/:id` | `{ actor, membership: { roleKey, enabled, version } }` | Update user role or toggle tenant access. |

### 3c. Directory Provisioning & Cross-App / Multi-Org Invitations
| Endpoint | Request JSON | Notes |
|---|---|---|
| `POST directory/ensure` | `{ tenantId, productUserId, email, fullName, subject?, providerUsername? }` | Returns `{ username, subject, existing?, confirmed? }`. Adopts existing confirmed/Cantra Cognito users safely. |
| `POST directory/operate` | `{ tenantId, productUserId, email, subject, providerUsername, operation: "invite"|"disable"|"enable"|"reset-password" }` | Returns `{ ok: true, alreadyConfirmed?, globalDisableSkipped? }`. **Multi-org safety:** `disable` skips global Cognito `AdminDisableUser` if user has active access elsewhere; `invite` skips password reset if already `CONFIRMED`. |
| `POST invitations` | `{ actor, email, fullName, roleKey, expiresInHours? }` | Returns `{ invitation, token }`. `409` if user already in this org or pending invite exists; sets `existingIdentity: true` if email already owns an identity in another org/app. |
| `POST invitations/list` | `{ actor }` | `{ invitations: [...] }` |
| `POST invitations/:id/revoke` | `{ actor }` | `{ ok: true }` |
| `POST invitations/accept` | `{ token, productUserId? }` | Ensures Cognito identity, sends temp-password invite ONLY if not confirmed, creates `AccessMembership(roleKey)`, returns `{ ok: true, invitationId, tenantId, roleKey, subject, username, email, fullName, alreadyConfirmed }`. |

---

## 4. Database Changes in Care Home Backend

1. **`User` table (multi-org per human):**
   - Add `cognitoSub String?` and `authMode` (`'Cognito'`).
   - **Drop** global unique indexes on `email` and `cognitoSub`.
   - **Add** composite uniques `@@unique([tenantId, email])` and `@@unique([tenantId, cognitoSub])` + indexes on `email` and `cognitoSub`.
   - **Required Postgres partial unique indexes** (since `UNIQUE("tenantId", ...)` allows multiple `NULL`s):
     ```sql
     CREATE UNIQUE INDEX "User_platform_email_key" ON "User"("email") WHERE "tenantId" IS NULL;
     CREATE UNIQUE INDEX "User_platform_cognitoSub_key" ON "User"("cognitoSub") WHERE "tenantId" IS NULL;
     ```
   - Audit every `user.findUnique({ where: { email } })` or `{ cognitoSub }` in the backend and replace with `findFirst` / tenant-scoped `where: { tenantId, ... }` (excluding platform SuperAdmins with `tenantId: null`).

2. **`CognitoSession` table:**
   - Columns: `id (UUID PK)`, `userId`, `tenantId (nullable)`, `issuer`, `subject`, `authenticatedAt`, `expiresAt` (7 days), `activeBranchId (nullable)`, `refreshHash` (SHA-256 of opaque browser/mobile refresh token), `previousRefreshHash`, `previousValidUntil` (10s concurrent-tab grace window), `sealedCredentials` (AES-256-GCM JSON containing `{ browserRefresh, providerRefresh, app, mfaVerified: true }`), `revokedAt`.

3. **`CognitoRevocation` table:**
   - Composite PK `(issuer, subject)` + `revokedBefore DateTime`. Check `authenticatedAt <= revokedBefore` on session create, authenticate, refresh, and org switch.
   - **Multi-org disable isolation:** When disabling a user in Org B, always revoke `CognitoSession` rows for that `userId`, but only write `CognitoRevocation` if the user has **zero** other active `User` rows sharing that `cognitoSub`.

---

## 5. Backend Replacement Blueprint (`backend`)

1. **Remove Legacy Auth Components (once Cognito cutover is complete):**
   - Remove local password `bcrypt` verification from primary login, local `otplib` TOTP secret generation/QR endpoints, local HS256 JWT signing for new logins, and any email/password `User.create` flows outside Cognito provisioning/invitations.

2. **Implement `AuthAccessClient` + `CognitoSessions`:**
   - Call `POST product/sync` in `onModuleInit` with Care Home's permission catalog (e.g., `carePlans.read`, `medication.administer`, etc.).
   - Keep `isEnrolled(tenantId)` cached briefly (`30s`) with fail-closed behavior if `auth-access` errors or returns `403`.
   - On `sessions.create(identity, { app, requireSuperAdmin })`:
     - Enforce `identity.mfaVerified === true`.
     - Load all non-deleted `User` rows matching `cognitoSub: identity.subject`. For `superadmin`, require `tenantId === null && role === 'SuperAdmin'`. For `web`/mobile, select the first active org user passing local eligibility + `auth-access POST check`.
     - Create `CognitoSession`, issue Care Home RS256 `access_token` (`{ sub: userId, sid: session.id, mfaVerified: true, app, roleName, tenantId, permissions }`, 5h TTL), and opaque refresh token `chc1.<sessionId>.<43-char-secret>`.
   - On every authenticated request (`JwtStrategy` / `JwtAuthGuard`):
     - Extract RS256 JWT from `access_token` cookie **or** `Authorization: Bearer <token>` (for mobile).
     - Verify RS256 signature with `COGNITO_APP_PUBLIC_KEY_B64`, load active unrevoked `CognitoSession`, load `User`, check `CognitoRevocation`, and call `auth-access POST check` to hydrate live permissions.

3. **Public Auth Endpoints (`backend`):**
   - **Web & SuperAdmin (cookie-based + CSRF Origin check):**
     - `POST /api/auth/cognito/direct/{login,respond,forgot-password,confirm-forgot-password}`: validate `Origin` + `Host` to resolve `app` (`"web"` or `"superadmin"`). When `auth-access` returns `MFA_SETUP` with `otpAuthUri`, generate `qrCodeDataUrl` via `qrcode`. When `AUTHENTICATED`, set `HttpOnly; Secure; SameSite=Lax` `access_token` (path `/`) and `refresh_token` (path `/api/auth`) cookies and return `{ status: "AUTHENTICATED", user }`.
     - `POST /api/auth/refresh`: validate refresh token with row-level `FOR UPDATE` lock (`previousValidUntil` 10s grace window), call `auth-access POST oauth/refresh`, update `CognitoSession`, rotate both cookies.
     - `POST /api/auth/logout`: revoke `CognitoSession`, call `auth-access POST oauth/revoke`, clear cookies, return `{ success: true, signOutUrl }`.
   - **Mobile (Bearer-based — no browser `Origin` check):**
     - `POST /api/auth/mobile/cognito/direct/{login,respond,forgot-password,confirm-forgot-password}`: call `auth-access` with `app: "web"`; if `AUTHENTICATED`, return `{ status: "AUTHENTICATED", accessToken, refreshToken, expiresAt, user }` in JSON body.
     - `POST /api/auth/mobile/refresh` & `POST /api/auth/mobile/logout`: same session rotation/revocation taking `{ refreshToken }` in JSON body.
   - **Multi-Organization Switcher (Web & Mobile):**
     - `GET /api/auth/organizations`: list every active organization linked to `session.subject` that passes `auth-access POST check`.
     - `POST /api/auth/switch-organization` (`{ tenantId }`): verify target membership via `auth-access POST check`, update `CognitoSession.userId` + `tenantId`, and issue a fresh RS256 `access_token` (cookie for web, JSON for mobile).

4. **Tenant Onboarding & User Invitations:**
   - **SuperAdmin tenant creation:** Create tenant + initial Admin user (`authMode: 'Cognito', passwordHash: null`) without asking for a password → on email verification (or SuperAdmin manual trigger), call `enrollTenant` + `ensureDirectoryIdentity` + `bootstrapTenantAdmin` + `operateDirectory("invite")`.
   - **Common Access Console / Staff Invitations:** Scope duplicate-email check by `(tenantId, email)` (reject `409` only within the same organization). Create pending local user + `CognitoProvisioning` row → on verification token confirm, call `ensureDirectoryIdentity` + `operateDirectory("invite")` (or central `invitations` + `invitations/accept`); if `alreadyConfirmed: true`, mark user active immediately without resetting their password.

---

## 6. Frontend & Mobile Blueprint (`web`, `superadmin`, `mobile`)

1. **Web & SuperAdmin (`/login` + Middleware + Switcher):**
   - Implement a single native state machine on `/login`: `credentials` → `NEW_PASSWORD_REQUIRED` → `MFA_SETUP` (render QR `<img src={qrCodeDataUrl} />` + copyable secret key + 6-digit input) → `SOFTWARE_TOKEN_MFA` (6-digit code) → `AUTHENTICATED`, plus `forgot-password` (request code → confirm code + new password).
   - Call `/api/auth/cognito/direct/*` with `credentials: "include"`. Never touch `localStorage` or `sessionStorage`. After `AUTHENTICATED`, reload `/dashboard` (`window.location.replace`).
   - Next.js middleware verifies `access_token` cookie signature locally via `COGNITO_APP_PUBLIC_KEY_B64` (`RS256`, requiring `mfaVerified === true`) and validates live session via backend `/api/auth/me`.
   - Add `<OrganizationSwitcher />` in the header when `organizations.length > 1`, plus an Access Settings invite UI.

2. **Mobile App (`mobile`):**
   - Replace legacy login & MFA screens with the exact same 5-state native flow calling `/api/auth/mobile/cognito/direct/*`.
   - Store `accessToken` & `refreshToken` **exclusively** in encrypted OS storage (`expo-secure-store`). Never use `AsyncStorage`.
   - Attach `Authorization: Bearer <accessToken>` on all API calls; intercept `401` with a single-flight `/api/auth/mobile/refresh` lock; clear secure storage & call `/api/auth/mobile/logout` on sign out.
   - Surface organization switching in mobile settings/header using `GET /api/auth/organizations` and `POST /api/auth/switch-organization`.

---

## 7. Execution Checklist for Target Repo LLM

1. Inspect Care Home's existing auth, user/tenant models, guards, Next.js middleware, and mobile auth store before editing.
2. Add Prisma migration for `User(tenantId, email)`, `User(tenantId, cognitoSub)`, partial unique indexes for `tenantId IS NULL`, `CognitoSession`, and `CognitoRevocation`; update all `findUnique({ where: { email | cognitoSub } })` queries.
3. Implement `AuthAccessClient` (syncing Care Home permissions on boot), `CognitoSessions`, `JwtAuthGuard`, web/superadmin `cognito/direct` + `organizations` + `switch-organization` endpoints, and mobile `/api/auth/mobile/*` endpoints.
4. Wire tenant onboarding + cross-org/cross-app user invitation endpoints cleanly; ensure disabling a user in one org does not globally lock their other orgs/apps.
5. Replace Web, SuperAdmin, and Mobile login/MFA/forgot-password UIs cleanly and remove obsolete local password/TOTP/HS256 auth code.
6. Verify typecheck, lint, unit/integration tests, and end-to-end flows: first-login password change + TOTP QR setup, returning TOTP login, forgot password, mobile Bearer login/refresh, cross-org user invite + org switch, and multi-org disable isolation.
