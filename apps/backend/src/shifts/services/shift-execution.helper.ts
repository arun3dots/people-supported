import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { prisma, type PrismaTransactionClient } from '@repo/db';

export function queryShiftActivityLogs(shiftId: string, tenantId: string) {
  return prisma.staffShiftLog.findMany({
    where: { shiftId, tenantId },
    include: {
      user: { select: { id: true, fullName: true, email: true } },
      shift: { include: { type: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createEndShiftHandoverTx(params: {
  tx: PrismaTransactionClient;
  tenantId: string;
  branchId: string;
  shiftId: string;
  staffShiftLogId: string;
  wingId: string | null;
  userId: string;
  handoverType?: string;
  handoverNotes?: string;
  tasksTotal?: number;
  tasksCompleted?: number;
  now: Date;
}): Promise<void> {
  const trimmedNotes = params.handoverNotes?.trim();
  if (!trimmedNotes) return;
  const missed =
    params.tasksTotal != null && params.tasksCompleted != null
      ? Math.max(0, params.tasksTotal - params.tasksCompleted)
      : 0;
  await params.tx.shiftHandover.create({
    data: {
      tenantId: params.tenantId,
      branchId: params.branchId,
      shiftId: params.shiftId,
      staffShiftLogId: params.staffShiftLogId,
      wingId: params.wingId,
      authorUserId: params.userId,
      handoverType: params.handoverType ?? 'General',
      comment: trimmedNotes,
      missedTasks: missed,
      incidentCount: 0,
      lockedAt: params.now,
      createdById: params.userId,
      updatedById: params.userId,
    },
  });
}
import type { RotaPolicyService } from './rota-policy.service';
import { haversineDistanceMeters } from './rota-auth.helper';

export const CLOCK_SKEW_MS = 60 * 1000;

export async function verifyUserAssignedToShift(
  shiftId: string,
  tenantId: string,
  userId: string,
): Promise<{ slotId: string | null }> {
  const assignment = await prisma.shiftAssignment?.findFirst?.({
    where: {
      shiftId,
      userId,
      deletedAt: null,
      shift: { tenantId, deletedAt: null },
    },
    select: { id: true, slotId: true },
  });
  if (assignment) {
    return { slotId: assignment.slotId ?? null };
  }

  const slot = await prisma.shiftRoleSlot?.findFirst?.({
    where: {
      shiftId,
      tenantId,
      assignedUserId: userId,
      deletedAt: null,
    },
    select: { id: true },
  });
  if (slot) {
    return { slotId: slot.id };
  }

  throw new ForbiddenException(
    'You are not assigned to this shift and cannot perform clock-in, clock-out, or handover actions.',
  );
}

export async function resolveClockInPolicy(
  tenantId: string,
  branchId: string,
  policyService?: RotaPolicyService,
): Promise<{
  earlyClockInMinutes: number;
  lateClockInGraceMinutes: number;
  requireGeofence: boolean;
}> {
  if (policyService) {
    const cfg = await policyService.getCompliancePolicyConfig(
      tenantId,
      branchId,
    );
    return {
      earlyClockInMinutes: cfg.earlyClockInMinutes ?? 15,
      lateClockInGraceMinutes: cfg.lateClockInGraceMinutes ?? 30,
      requireGeofence: cfg.requireGeofence,
    };
  }
  const dbPolicy = await prisma.branchRotaPolicy?.findFirst?.({
    where: { tenantId, branchId, deletedAt: null },
  });
  return {
    earlyClockInMinutes: dbPolicy?.earlyClockInMinutes ?? 15,
    lateClockInGraceMinutes: dbPolicy?.lateClockInGraceMinutes ?? 30,
    requireGeofence: dbPolicy?.requireGeofence ?? false,
  };
}

export function resolveGeofenceStatus(params: {
  requireGeofence: boolean;
  clockInLat?: number | null;
  clockInLng?: number | null;
  targetLat?: number | null;
  targetLng?: number | null;
  radiusMeters?: number | null;
}): 'Inside' | 'Outside' | 'Bypassed' | 'NotRequired' {
  const hasTarget =
    params.targetLat != null &&
    params.targetLng != null &&
    params.radiusMeters != null &&
    params.radiusMeters > 0;
  const hasCoords = params.clockInLat != null && params.clockInLng != null;

  if (!hasTarget) {
    return params.requireGeofence ? 'Bypassed' : 'NotRequired';
  }
  if (!hasCoords) {
    if (params.requireGeofence) {
      throw new BadRequestException(
        'GPS coordinates are required by branch geofence policy to clock in.',
      );
    }
    return 'NotRequired';
  }

  const distance = haversineDistanceMeters(
    params.clockInLat!,
    params.clockInLng!,
    params.targetLat!,
    params.targetLng!,
  );
  const status = distance <= params.radiusMeters! ? 'Inside' : 'Outside';
  if (params.requireGeofence && status === 'Outside') {
    throw new BadRequestException(
      `Clock-in location is ${distance}m away, outside the ${params.radiusMeters}m geofence radius.`,
    );
  }
  return status;
}
