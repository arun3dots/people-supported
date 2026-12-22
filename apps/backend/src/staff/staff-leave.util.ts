import type { User } from '@repo/db';
import { RotaReadFacade } from '../rota-read/rota-read.facade';

const defaultRotaRead = new RotaReadFacade();

/**
 * Resolves staff currently on Approved unified LeaveRequest using UK calendar-day
 * inclusive bounds (full-day) or exact timestamps (partial-day) via RotaReadFacade.
 */
export async function getStaffOnLeaveIds(
  users: Pick<User, 'id' | 'tenantId'>[],
  branchId: string,
  now = new Date(),
  rotaRead: RotaReadFacade = defaultRotaRead,
): Promise<Set<string>> {
  if (users.length === 0) return new Set();

  const userIds = users.map((user) => user.id);
  const tenantIds = [
    ...new Set(
      users
        .map((user) => user.tenantId)
        .filter((id): id is string => id !== null),
    ),
  ];

  return rotaRead.getStaffOnLeaveIds(tenantIds, userIds, now, branchId);
}
