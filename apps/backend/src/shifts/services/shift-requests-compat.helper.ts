import { prisma } from '@repo/db';

export function normalizeLegacyShiftRequestStatus(
  status: string,
): 'Pending' | 'Approved' | 'Rejected' {
  if (status === 'Approved') return 'Approved';
  if (
    status === 'Declined' ||
    status === 'Rejected' ||
    status === 'Cancelled'
  ) {
    return 'Rejected';
  }
  return 'Pending';
}

export function mapLeaveToLegacyShiftRequest(
  leave: {
    id: string;
    tenantId: string;
    branchId: string | null;
    staffId: string;
    status: string;
    startDate: Date;
    endDate: Date;
    startTime: Date | null;
    endTime: Date | null;
    reason: string | null;
    adminNotes: string | null;
    createdAt: Date;
    updatedAt: Date;
  },
  shiftId?: string | null,
) {
  return {
    id: leave.id,
    tenantId: leave.tenantId,
    branchId: leave.branchId,
    userId: leave.staffId,
    type: 'Leave',
    status: normalizeLegacyShiftRequestStatus(leave.status),
    startTime: leave.startTime ?? leave.startDate,
    endTime: leave.endTime ?? leave.endDate,
    reason: leave.reason,
    notes: leave.adminNotes,
    shiftId: shiftId ?? null,
    createdAt: leave.createdAt,
    updatedAt: leave.updatedAt,
  };
}

export function mapSwapToLegacyShiftRequest(
  swap: {
    id: string;
    tenantId: string;
    branchId: string;
    requesterUserId: string;
    status: string;
    reason: string | null;
    managerNote: string | null;
    createdAt: Date;
    updatedAt: Date;
  },
  start: Date,
  end: Date,
  shiftId: string,
) {
  return {
    id: swap.id,
    tenantId: swap.tenantId,
    branchId: swap.branchId,
    userId: swap.requesterUserId,
    type: 'Cover',
    status: normalizeLegacyShiftRequestStatus(swap.status),
    startTime: start,
    endTime: end,
    reason: swap.reason,
    notes: swap.managerNote,
    shiftId,
    createdAt: swap.createdAt,
    updatedAt: swap.updatedAt,
  };
}

export async function loadUnifiedCompatRequests(params: {
  tenantId: string;
  userId?: string;
  branchId?: string;
  legacy: Array<{ id: string; createdAt: Date; [key: string]: unknown }>;
}) {
  const { tenantId, userId, branchId, legacy } = params;
  const [leaves, swaps] = await Promise.all([
    prisma.leaveRequest?.findMany
      ? prisma.leaveRequest.findMany({
          where: {
            tenantId,
            deletedAt: null,
            ...(userId ? { staffId: userId } : {}),
            ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
          },
          include: {
            staff: {
              select: {
                id: true,
                fullName: true,
                email: true,
                role: { select: { id: true, name: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        })
      : Promise.resolve([]),
    prisma.shiftSwapRequest?.findMany
      ? prisma.shiftSwapRequest.findMany({
          where: {
            tenantId,
            deletedAt: null,
            ...(userId
              ? { OR: [{ requesterUserId: userId }, { targetUserId: userId }] }
              : {}),
            ...(branchId ? { branchId } : {}),
          },
          include: {
            requesterUser: {
              select: {
                id: true,
                fullName: true,
                email: true,
                role: { select: { id: true, name: true } },
              },
            },
            requesterSlot: {
              include: {
                shift: { include: { type: true, branch: true, wing: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        })
      : Promise.resolve([]),
  ]);

  const migratedLegacyIds = new Set(
    leaves
      .map((l) => l.legacyShiftRequestId)
      .filter((id): id is string => Boolean(id)),
  );
  const dedupedLegacy = legacy.filter((r) => !migratedLegacyIds.has(r.id));

  const mappedLeaves = leaves.map((l) => ({
    id: l.id,
    tenantId: l.tenantId,
    branchId: l.branchId,
    userId: l.staffId,
    type: 'Leave',
    leaveType: l.type,
    status: normalizeLegacyShiftRequestStatus(l.status),
    canonicalStatus: l.status,
    startTime: l.startTime ?? l.startDate,
    endTime: l.endTime ?? l.endDate,
    reason: l.reason,
    notes: l.adminNotes,
    shiftId: null,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
    user: l.staff,
    shift: null,
  }));

  const mappedSwaps = swaps.map((s) => ({
    id: s.id,
    tenantId: s.tenantId,
    branchId: s.branchId,
    userId: s.requesterUserId,
    type: s.requestType === 'Swap' ? 'Change' : 'Cover',
    status: normalizeLegacyShiftRequestStatus(s.status),
    canonicalStatus: s.status,
    startTime: s.requesterSlot.shift.startTime,
    endTime: s.requesterSlot.shift.endTime,
    reason: s.reason,
    notes: s.managerNote,
    shiftId: s.requesterSlot.shiftId,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    user: s.requesterUser,
    shift: s.requesterSlot.shift,
  }));

  return [...mappedLeaves, ...mappedSwaps, ...dedupedLegacy].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}
