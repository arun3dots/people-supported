import {
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { z } from "@repo/schema";
import { createPublicKey, verify, type KeyObject } from "node:crypto";

const headerSchema = z.object({
  alg: z.literal("RS256"),
  kid: z.string().min(1).max(128),
});
const jwksSchema = z.object({
  keys: z
    .array(
      z.object({
        kty: z.literal("RSA"),
        alg: z.literal("RS256"),
        use: z.literal("sig"),
        kid: z.string().min(1).max(128),
        n: z.string().max(2048),
        e: z.string().max(16),
      }),
    )
    .max(32),
});
const baseClaims = z.object({
  iss: z.string(),
  sub: z.string().uuid(),
  exp: z.number().int(),
  iat: z.number().int(),
  nbf: z.number().int().optional(),
});

export class AccessJwksVerifier {
  private keys = new Map<string, KeyObject>();
  private fetchedAt = 0;
  private loading?: Promise<void>;

  async verifyRs256(jwt: string, issuer: string) {
    const [headRaw, bodyRaw, sigRaw, extra] = jwt.split(".");
    if (
      extra !== undefined ||
      !headRaw ||
      !bodyRaw ||
      !sigRaw ||
      headRaw.length > 1024
    ) {
      throw new UnauthorizedException();
    }
    const { kid } = headerSchema.parse(
      JSON.parse(Buffer.from(headRaw, "base64url").toString("utf8")) as unknown,
    );
    const age = Date.now() - this.fetchedAt;
    if (age >= 60 * 60_000 || (!this.keys.has(kid) && age >= 30_000)) {
      this.loading ??= this.loadKeys(issuer).finally(() => {
        this.loading = undefined;
      });
      await this.loading;
    }
    const key = this.keys.get(kid);
    if (!key) throw new UnauthorizedException();
    const ok = verify(
      "RSA-SHA256",
      Buffer.from(`${headRaw}.${bodyRaw}`),
      key,
      Buffer.from(sigRaw, "base64url"),
    );
    if (!ok) throw new UnauthorizedException();
    const claims = baseClaims
      .passthrough()
      .parse(
        JSON.parse(
          Buffer.from(bodyRaw, "base64url").toString("utf8"),
        ) as unknown,
      );
    const now = Math.floor(Date.now() / 1000);
    if (
      claims.iss !== issuer ||
      claims.exp <= now ||
      (claims.nbf !== undefined && claims.nbf > now + 30)
    ) {
      throw new UnauthorizedException();
    }
    return claims;
  }

  private async loadKeys(issuer: string) {
    try {
      const response = await fetch(`${issuer}/.well-known/jwks.json`, {
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error();
      const { keys } = jwksSchema.parse(await response.json());
      const next = new Map<string, KeyObject>();
      for (const { kid, kty, n, e } of keys) {
        const key = createPublicKey({ format: "jwk", key: { kty, n, e } });
        if (
          next.has(kid) ||
          (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
        ) {
          throw new Error();
        }
        next.set(kid, key);
      }
      this.keys = next;
      this.fetchedAt = Date.now();
    } catch {
      throw new ServiceUnavailableException(
        "Cognito signing keys are unavailable.",
      );
    }
  }
}
