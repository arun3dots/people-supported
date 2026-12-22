import { prisma, type Prisma, type Shift } from '@repo/db';
import type { PreviousShiftHandoverDTO } from '@repo/schema';

/**
 * Loads previous completed shift handovers from both StaffShiftLog notes and
 * multi-record ShiftHandover entries (deduplicated by staffShiftLogId).
 */
export async function loadPreviousShiftHandovers(
  shift: Pick<Shift, 'id' | 'tenantId' | 'branchId' | 'wingId' | 'startTime'>,
  residentIds: string[],
  roomIds: string[],
): Promise<PreviousShiftHandoverDTO[]> {
  const scope: Prisma.ShiftWhereInput[] = [];
  if (residentIds.length) {
    scope.push({
      assignments: {
        some: {
          deletedAt: null,
          assignedResidentIds: { hasSome: residentIds },
        },
      },
    });
  }
  if (roomIds.length) {
    scope.push({
      assignments: {
        some: {
          deletedAt: null,
          assignedRoomIds: { hasSome: roomIds },
        },
      },
    });
  }
  if (shift.wingId) scope.push({ wingId: shift.wingId });

  const priorShiftFilter: Prisma.ShiftWhereInput = {
    id: { not: shift.id },
    tenantId: shift.tenantId,
    branchId: shift.branchId,
    deletedAt: null,
    startTime: { lt: shift.startTime },
    ...(scope.length ? { OR: scope } : {}),
  };

  const [logs, shiftHandovers] = await Promise.all([
    prisma.staffShiftLog.findMany({
      where: {
        tenantId: shift.tenantId,
        branchId: shift.branchId,
        status: 'Completed',
        actualEndTime: { lte: new Date() },
        handoverNotes: { not: null },
        shift: priorShiftFilter,
      },
      include: {
        user: {
          select: {
            fullName: true,
            role: { select: { name: true } },
            profile: { select: { profilePhotoUrl: true } },
          },
        },
        shift: {
          select: { startTime: true, type: { select: { name: true } } },
        },
      },
      orderBy: { actualEndTime: 'desc' },
      take: 10,
    }),
    prisma.shiftHandover?.findMany
      ? prisma.shiftHandover.findMany({
          where: {
            tenantId: shift.tenantId,
            branchId: shift.branchId,
            deletedAt: null,
            shift: priorShiftFilter,
          },
          include: {
            authorUser: {
              select: {
                fullName: true,
                role: { select: { name: true } },
                profile: { select: { profilePhotoUrl: true } },
              },
            },
            shift: {
              select: {
                startTime: true,
                endTime: true,
                type: { select: { name: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        })
      : Promise.resolve([]),
  ]);

  const seenLogIds = new Set<string>();
  const results: PreviousShiftHandoverDTO[] = [];

  for (const log of logs) {
    if (!log.handoverNotes?.trim()) continue;
    seenLogIds.add(log.id);
    results.push({
      id: log.id,
      staffId: log.userId,
      staffName: log.user.fullName,
      staffRole: log.user.role?.name ?? null,
      staffAvatarUrl: log.user.profile?.profilePhotoUrl ?? null,
      shiftName: log.shift.type?.name ?? 'Previous Shift',
      startTime: log.shift.startTime.toISOString(),
      endTime: log.actualEndTime?.toISOString() ?? null,
      handoverNotes: log.handoverNotes.trim(),
    });
  }

  for (const h of shiftHandovers) {
    if (!h.comment?.trim()) continue;
    if (h.staffShiftLogId && seenLogIds.has(h.staffShiftLogId)) continue;
    results.push({
      id: h.id,
      staffId: h.authorUserId,
      staffName: h.authorUser.fullName,
      staffRole: h.authorUser.role?.name ?? null,
      staffAvatarUrl: h.authorUser.profile?.profilePhotoUrl ?? null,
      shiftName: h.shift.type?.name ?? 'Previous Shift',
      startTime: h.shift.startTime.toISOString(),
      endTime: h.lockedAt?.toISOString() ?? h.shift.endTime.toISOString(),
      handoverNotes: h.comment.trim(),
    });
  }

  return results.slice(0, 10);
}
