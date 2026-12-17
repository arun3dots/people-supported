const SENSITIVE_USER_FIELDS = new Set<string>([
  'passwordHash',
  'mfaSecret',
  'verificationToken',
  'verificationTokenExpiry',
  'resetToken',
  'resetTokenExpiry',
  'mfaResetToken',
  'mfaResetTokenExpiry',
  'failedLoginAttempts',
  'lockedUntil',
]);

/**
 * Returns a shallow clone of a Prisma User (or extended staff record) with all
 * authentication secrets, tokens, and lockout state stripped so they are never
 * serialized in API responses or audit logs.
 */
export function stripSensitiveUserFields<T extends Record<string, unknown>>(
  record: T,
): T {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!SENSITIVE_USER_FIELDS.has(key)) {
      sanitized[key] = value;
    }
  }
  return sanitized as T;
}
