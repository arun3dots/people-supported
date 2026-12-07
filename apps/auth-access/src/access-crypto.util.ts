import { UnauthorizedException } from "@nestjs/common";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const prefix = "aa1";

export function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

export function randomSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function parseEncryptionKey(raw?: string): Buffer {
  const value = raw?.trim() ?? "";
  if (/^[0-9a-f]{64}$/i.test(value)) {
    return Buffer.from(value, "hex");
  }
  const decoded = Buffer.from(value, "base64");
  if (decoded.length === 32 && decoded.toString("base64") === value) {
    return decoded;
  }
  throw new Error(
    "AUTH_ACCESS_ENCRYPTION_KEY must be a 32-byte hex or base64 secret.",
  );
}

export function sealValue(plaintext: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${prefix}.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function unsealValue(sealed: string, key: Buffer): string {
  const [head, ivRaw, tagRaw, payloadRaw, extra] = sealed.split(".");
  if (
    head !== prefix ||
    extra !== undefined ||
    !ivRaw ||
    !tagRaw ||
    !payloadRaw
  ) {
    throw new UnauthorizedException("Session credentials unavailable.");
  }
  try {
    const iv = Buffer.from(ivRaw, "base64url");
    const tag = Buffer.from(tagRaw, "base64url");
    const payload = Buffer.from(payloadRaw, "base64url");
    if (iv.length !== 12 || tag.length !== 16 || payload.length === 0) {
      throw new Error();
    }
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const value = Buffer.concat([
      decipher.update(payload),
      decipher.final(),
    ]).toString("utf8");
    if (!value) throw new Error();
    return value;
  } catch {
    throw new UnauthorizedException("Session credentials unavailable.");
  }
}
