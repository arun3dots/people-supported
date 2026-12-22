import { prisma } from '@repo/db';
import {
  getUkDayBounds,
  isWorkingShift,
  rangesOverlap,
  resolveLeaveWindow,
} from '@repo/rota-engine';

export interface ActiveAssignmentScope {
  shiftId: string | null;
  residentIds: string[];
  roomIds: string[];
  wingIds: string[];
}

export interface ShiftScopeRow {
  shiftId: string;
  assignedResidentIds: string[];
  assignedRoomIds: string[];
  shift: {
    id: string;
    wingId: string | null;
    shiftCategory?: string | null;
    careType?: string | null;
    startTime: Date;
    endTime: Date;
  };
}

export function isWorkingRow(
  row?: {
    shiftCategory?: string | null;
    careType?: string | null;
  } | null,
): boolean {
  if (!row) return true;
  return isWorkingShift(row.shiftCategory ?? null, row.careType ?? null);
}

/**
 * Resolves unique active resident IDs across explicit assignedResidentIds,
 * assignedRoomIds (via Bed.roomId), and wing-level assignments (via Bed.room.wingId).
 * Never broadens to branch-wide residents.
 */
export async function resolveResidentIdsFromScope(
  tenantId: string,
  residentIds: readonly string[],
  roomIds: readonly string[],
  wingIds: readonly string[],
): Promise<string[]> {
  const uniqueResidents = new Set<string>(
    residentIds.filter((id) => typeof id === 'string' && id.trim().length > 0),
  );
  const uniqueRooms = Array.from(
    new Set(
      roomIds.filter((id) => typeof id === 'string' && id.trim().length > 0),
    ),
  );
  const uniqueWings = Array.from(
    new Set(
      wingIds.filter((id) => typeof id === 'string' && id.trim().length > 0),
    ),
  );

  if (uniqueRooms.length === 0 && uniqueWings.length === 0) {
    return Array.from(uniqueResidents);
  }

  const orConditions: Array<Record<string, unknown>> = [];
  if (uniqueRooms.length > 0) {
    orConditions.push({ bed: { roomId: { in: uniqueRooms } } });
  }
  if (uniqueWings.length > 0) {
    orConditions.push({ bed: { room: { wingId: { in: uniqueWings } } } });
  }

  const locationResidents = await prisma.resident.findMany({
    where: {
      tenantId,
      deletedAt: null,
      status: { not: 'Draft' },
      OR: orConditions,
    },
    select: { id: true },
  });

  for (const res of locationResidents) {
    uniqueResidents.add(res.id);
  }

  return Array.from(uniqueResidents);
}

/**
 * Collects explicit resident/room IDs and wing IDs from working shift assignments.
 * When an assignment specifies neither explicit residents nor explicit rooms,
 * the shift's wingId grants wing-level coverage (Nursing / Residential / SharedCore).
 */
export function extractScopeFromAssignments(
  assignments: readonly ShiftScopeRow[],
): Omit<ActiveAssignmentScope, 'shiftId'> {
  const residentIds = new Set<string>();
  const roomIds = new Set<string>();
  const wingIds = new Set<string>();

  for (const row of assignments) {
    if (!isWorkingRow(row.shift)) continue;

    const directResidents = (row.assignedResidentIds ?? []).filter(
      (id) => typeof id === 'string' && id.trim().length > 0,
    );
    const directRooms = (row.assignedRoomIds ?? []).filter(
      (id) => typeof id === 'string' && id.trim().length > 0,
    );

    for (const rId of directResidents) residentIds.add(rId);
    for (const rmId of directRooms) roomIds.add(rmId);

    if (
      directResidents.length === 0 &&
      directRooms.length === 0 &&
      row.shift?.wingId
    ) {
      wingIds.add(row.shift.wingId);
    }
  }

  return {
    residentIds: Array.from(residentIds),
    roomIds: Array.from(roomIds),
    wingIds: Array.from(wingIds),
  };
}

/**
 * Queries unified LeaveRequest rows and evaluates exact UK calendar-day inclusive bounds
 * (for full-day leave) or exact timestamps (for partial-day leave) via @repo/rota-engine.
 */
export async function findStaffOnLeaveInRange(params: {
  tenantIds: string[];
  userIds?: string[];
  branchId?: string;
  rangeStart: Date;
  rangeEnd: Date;
}): Promise<Set<string>> {
  const { tenantIds, userIds, branchId, rangeStart, rangeEnd } = params;
  if (tenantIds.length === 0) return new Set();
  if (userIds && userIds.length === 0) return new Set();

  // Pad DB pre-filter by +/- 1 day to avoid UTC/BST midnight edge misses; exact
  // UK calendar-day / partial-day overlap is evaluated in-memory via @repo/rota-engine.
  const padMs = 24 * 60 * 60 * 1000;
  const paddedStart = new Date(rangeStart.getTime() - padMs);
  const paddedEnd = new Date(rangeEnd.getTime() + padMs);

  const leaves = await prisma.leaveRequest.findMany({
    where: {
      tenantId: tenantIds.length === 1 ? tenantIds[0] : { in: tenantIds },
      ...(userIds ? { staffId: { in: userIds } } : {}),
      ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
      status: 'Approved',
      deletedAt: null,
      startDate: { lte: paddedEnd },
      endDate: { gte: paddedStart },
    },
    select: {
      id: true,
      staffId: true,
      status: true,
      startDate: true,
      endDate: true,
      isPartialDay: true,
      startTime: true,
      endTime: true,
    },
  });

  const onLeave = new Set<string>();
  for (const leave of leaves) {
    const window = resolveLeaveWindow({
      id: leave.id,
      status: leave.status,
      startDate: leave.startDate,
      endDate: leave.endDate,
      isPartialDay: leave.isPartialDay,
      startTime: leave.startTime,
      endTime: leave.endTime,
    });
    if (rangesOverlap(rangeStart, rangeEnd, window.start, window.end)) {
      onLeave.add(leave.staffId);
    }
  }

  return onLeave;
}

export function getUkDayWindowForInstant(date: Date): {
  start: Date;
  end: Date;
} {
  const bounds = getUkDayBounds(date);
  return { start: bounds.start, end: bounds.end };
}

export async function loadActiveAssignmentScopeForUser(
  tenantId: string,
  userId: string | undefined,
  date: Date = new Date(),
  options?: { shiftId?: string; includeAllDayAssignments?: boolean },
): Promise<ActiveAssignmentScope> {
  const empty: ActiveAssignmentScope = {
    shiftId: null,
    residentIds: [],
    roomIds: [],
    wingIds: [],
  };
  if (!tenantId) return empty;

  if (options?.shiftId && options.shiftId !== 'active') {
    const shift = await prisma.shift.findFirst({
      where: {
        id: options.shiftId,
        tenantId,
        deletedAt: null,
        status: 'Published',
      },
      select: {
        id: true,
        wingId: true,
        shiftCategory: true,
        careType: true,
        startTime: true,
        endTime: true,
        assignments: {
          where: { deletedAt: null, ...(userId ? { userId } : {}) },
          select: {
            shiftId: true,
            assignedResidentIds: true,
            assignedRoomIds: true,
          },
        },
      },
    });
    if (!shift || !isWorkingRow(shift)) return empty;
    const rows: ShiftScopeRow[] = shift.assignments.map((a) => ({
      shiftId: a.shiftId,
      assignedResidentIds: a.assignedResidentIds,
      assignedRoomIds: a.assignedRoomIds,
      shift,
    }));
    const extracted = extractScopeFromAssignments(rows);
    return {
      shiftId: shift.id,
      residentIds: extracted.residentIds,
      roomIds: extracted.roomIds,
      wingIds:
        extracted.residentIds.length === 0 &&
        extracted.roomIds.length === 0 &&
        shift.wingId
          ? [shift.wingId]
          : extracted.wingIds,
    };
  }

  if (!userId) return empty;

  const { start, end } = getUkDayWindowForInstant(date);
  const dayAssignments = await prisma.shiftAssignment.findMany({
    where: {
      userId,
      deletedAt: null,
      shift: {
        tenantId,
        deletedAt: null,
        status: 'Published',
        startTime: { lte: end },
        endTime: { gte: start },
      },
    },
    select: {
      shiftId: true,
      assignedResidentIds: true,
      assignedRoomIds: true,
      shift: {
        select: {
          id: true,
          wingId: true,
          shiftCategory: true,
          careType: true,
          startTime: true,
          endTime: true,
        },
      },
    },
    orderBy: { shift: { startTime: 'asc' } },
  });

  const working = (dayAssignments as unknown as ShiftScopeRow[]).filter(
    (row) => !row.shift || isWorkingRow(row.shift),
  );
  if (working.length === 0) return empty;

  if (options?.includeAllDayAssignments) {
    return {
      shiftId: working[0]?.shiftId ?? null,
      ...extractScopeFromAssignments(working),
    };
  }

  const ongoing = working.filter(
    (r) =>
      r.shift &&
      r.shift.startTime.getTime() <= date.getTime() &&
      r.shift.endTime.getTime() >= date.getTime(),
  );
  const selected = ongoing.length > 0 ? ongoing : working;
  return {
    shiftId: selected[0]?.shiftId ?? null,
    ...extractScopeFromAssignments(selected),
  };
}
