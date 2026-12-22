import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { exportSPKI, generateKeyPair, SignJWT } from "jose";
import { COGNITO_APP_AUDIENCE, COGNITO_APP_ISSUER } from "@repo/schema";
import { middleware } from "./middleware";

async function createValidCognitoEnvAndToken() {
  const { privateKey, publicKey } = await generateKeyPair("RS256", {
    extractable: true,
  });
  const spki = await exportSPKI(publicKey);
  process.env.COGNITO_AUTH_ENABLED = "true";
  process.env.COGNITO_APP_PUBLIC_KEY_B64 = Buffer.from(spki).toString("base64");
  process.env.INTERNAL_API_URL = "http://127.0.0.1:4400/api";

  const token = await new SignJWT({
    sid: "22222222-2222-4222-8222-222222222222",
    mfaVerified: true,
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(COGNITO_APP_ISSUER)
    .setAudience(COGNITO_APP_AUDIENCE)
    .setSubject("33333333-3333-4333-8333-333333333333")
    .setExpirationTime("1h")
    .sign(privateKey);

  return token;
}

function makeRequest(path: string, token: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: { cookie: `access_token=${token}` },
  });
}

describe("web middleware custom-role rota.read access", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it("permits custom role with rota.read onto /admin/staff/rota and /admin/staff/requests, lands /dashboard on rota without looping, and blocks /admin/settings and /admin/residents", async () => {
    const token = await createValidCognitoEnvAndToken();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({
            userId: "user-custom-1",
            roleName: "Rota Coordinator",
            tenantId: "tenant-1",
            mfaVerified: true,
            permissions: {
              dashboard: { read: false },
              rota: { read: true },
            },
          }),
          { status: 200 },
        ),
      ),
    );

    const rotaRes = await middleware(makeRequest("/admin/staff/rota", token));
    expect(rotaRes.status).toBe(200);
    expect(rotaRes.headers.get("location")).toBeNull();

    const rotaSubRes = await middleware(
      makeRequest("/admin/staff/rota/patterns", token),
    );
    expect(rotaSubRes.status).toBe(200);
    expect(rotaSubRes.headers.get("location")).toBeNull();

    const reqRes = await middleware(makeRequest("/admin/staff/requests", token));
    expect(reqRes.status).toBe(200);
    expect(reqRes.headers.get("location")).toBeNull();

    // /dashboard must land directly on /admin/staff/rota (no redirect loop to /admin/dashboard!)
    const dashRes = await middleware(makeRequest("/dashboard", token));
    expect(dashRes.status).toBe(307);
    expect(dashRes.headers.get("location")).toBe(
      "http://localhost:3000/admin/staff/rota",
    );

    // Other /admin/* routes must remain blocked
    const settingsRes = await middleware(makeRequest("/admin/settings", token));
    expect(settingsRes.status).toBe(307);
    expect(settingsRes.headers.get("location")).toBe(
      "http://localhost:3000/dashboard",
    );

    const residentsRes = await middleware(makeRequest("/admin/residents", token));
    expect(residentsRes.status).toBe(307);
    expect(residentsRes.headers.get("location")).toBe(
      "http://localhost:3000/dashboard",
    );
  });

  it("blocks custom role without rota.read and blocks Carer from /admin/staff/rota", async () => {
    const token = await createValidCognitoEnvAndToken();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            userId: "user-billing-1",
            roleName: "Billing Clerk",
            mfaVerified: true,
            permissions: { dashboard: { read: false }, rota: { read: false } },
          }),
          { status: 200 },
        ),
      ),
    );
    const billingRes = await middleware(makeRequest("/admin/staff/rota", token));
    expect(billingRes.status).toBe(307);
    expect(billingRes.headers.get("location")).toBe(
      "http://localhost:3000/dashboard",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            userId: "user-carer-1",
            roleName: "Carer",
            mfaVerified: true,
            permissions: { rota: { read: true } },
          }),
          { status: 200 },
        ),
      ),
    );
    const carerRes = await middleware(makeRequest("/admin/staff/rota", token));
    expect(carerRes.status).toBe(307);
    expect(carerRes.headers.get("location")).toBe(
      "http://localhost:3000/dashboard",
    );
  });
});
