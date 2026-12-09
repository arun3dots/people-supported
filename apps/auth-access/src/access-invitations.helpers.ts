import type {
  AccessInvitationStatus,
  AccessInvitationSummary,
} from "@repo/schema";
import { createHash } from "node:crypto";
import type { Tx } from "./access-store.helpers";

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("base64url");
}

export function resolveInvitationStatus(
  status: string,
  expiresAt: Date,
  now: Date,
): AccessInvitationStatus {
  if (status === "Accepted" || status === "Revoked") return status;
  if (status === "Expired" || expiresAt <= now) return "Expired";
  return "Pending";
}

export function toInvitationSummary(
  row: {
    id: string;
    email: string;
    fullName: string;
    roleKey: string;
    status: string;
    existingIdentity: boolean;
    expiresAt: Date;
    createdAt: Date;
    acceptedAt: Date | null;
  },
  now: Date,
): AccessInvitationSummary {
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    roleKey: row.roleKey,
    status: resolveInvitationStatus(row.status, row.expiresAt, now),
    existingIdentity: row.existingIdentity,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
  };
}

export async function lockInviteScope(
  tx: Tx,
  productKey: string,
  tenantId: string,
  email: string,
) {
  const key = `access-invite:${productKey}:${tenantId}:${email}`;
  await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
