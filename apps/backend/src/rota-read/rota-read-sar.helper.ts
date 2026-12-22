import { prisma } from '@repo/db';

export interface StaffRotaSarExport {
  shiftAssignments: unknown[];
  shiftRoleSlots: unknown[];
  leaveRequests: unknown[];
  shiftSwapRequests: unknown[];
  shiftRequests: unknown[];
  staffAvailabilities: unknown[];
  staffShiftLogs: unknown[];
  shiftHandovers: unknown[];
}

export async function loadStaffRotaSarExport(
  tenantId: string,
  staffUserId: string,
): Promise<StaffRotaSarExport> {
  const limit = 500;
  const byUser = { tenantId, userId: staffUserId };
  const [
    shiftAssignments,
    shiftRoleSlots,
    leaveRequests,
    shiftSwapRequests,
    shiftRequests,
    staffAvailabilities,
    staffShiftLogs,
    shiftHandovers,
  ] = await Promise.all([
    prisma.shiftAssignment.findMany({
      where: { userId: staffUserId, shift: { tenantId } },
      include: { shift: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
    prisma.shiftRoleSlot.findMany({
      where: { tenantId, assignedUserId: staffUserId },
      include: { shift: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
    prisma.leaveRequest.findMany({
      where: { tenantId, staffId: staffUserId },
      orderBy: { startDate: 'desc' },
      take: limit,
    }),
    prisma.shiftSwapRequest.findMany({
      where: {
        tenantId,
        OR: [{ requesterUserId: staffUserId }, { targetUserId: staffUserId }],
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
    prisma.shiftRequest.findMany({
      where: byUser,
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
    prisma.staffAvailability.findMany({
      where: byUser,
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
    prisma.staffShiftLog.findMany({
      where: byUser,
      orderBy: { actualStartTime: 'desc' },
      take: limit,
    }),
    prisma.shiftHandover.findMany({
      where: { tenantId, authorUserId: staffUserId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
  ]);

  return {
    shiftAssignments,
    shiftRoleSlots,
    leaveRequests,
    shiftSwapRequests,
    shiftRequests,
    staffAvailabilities,
    staffShiftLogs,
    shiftHandovers,
  };
}
