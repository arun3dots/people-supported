import { Prisma } from '@repo/db';

const SKIPPED_RELATION_KEYS = new Set<string>([
  'shift',
  'shifts',
  'user',
  'staff',
  'createdBy',
  'updatedBy',
  'tenant',
  'branch',
  'wing',
  'scheme',
  'resident',
  'assignments',
  'shiftAssignments',
  'slots',
  'slot',
  'openOffers',
  'agencyBookings',
  'shiftHandovers',
  'staffShiftLogs',
  'rotaPeriod',
  'pattern',
  'requesterUser',
  'targetUser',
  'requesterSlot',
  'targetSlot',
  'authorUser',
  'claimedBy',
  'assignedUser',
]);

/**
 * Converts a Prisma model object (or any serializable value) into a Prisma-compatible
 * InputJsonValue. Eliminates `any` casts when writing to JSON columns and strips
 * circular/heavy Prisma relations before persisting to audit logs.
 */
export function toJsonValue(obj: unknown): Prisma.InputJsonValue {
  if (obj === null || obj === undefined) {
    return null as unknown as Prisma.InputJsonValue;
  }
  if (obj instanceof Date) return obj.toISOString();
  if (Array.isArray(obj)) {
    return obj.map((item) => toJsonValue(item)) as Prisma.InputJsonValue;
  }
  if (typeof obj === 'object') {
    const record = obj as Record<string, unknown>;
    const json: Record<string, Prisma.InputJsonValue> = {};
    for (const key of Object.keys(record)) {
      if (SKIPPED_RELATION_KEYS.has(key)) continue;
      json[key] = toJsonValue(record[key]);
    }
    return json;
  }
  if (
    typeof obj === 'string' ||
    typeof obj === 'number' ||
    typeof obj === 'boolean'
  ) {
    return obj;
  }
  if (typeof obj === 'bigint') return obj.toString();
  if (typeof obj === 'symbol') return obj.description ?? '';
  return null as unknown as Prisma.InputJsonValue;
}
