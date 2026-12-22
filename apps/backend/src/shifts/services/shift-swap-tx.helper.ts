import { ConflictException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type { ReviewShiftSwapManagerDTO } from '@repo/schema';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import type {
  EnforcedComplianceOutcome,
  RotaComplianceService,
} from './rota-compliance.service';

export function queryShiftSwapList(params: {
  tenantId: string;
  actorUserId: string;
  canManage: boolean;
  effectiveBranchId?: string;
  status?: string;
}) {
  return prisma.shiftSwapRequest.findMany({
    where: {
      tenantId: params.tenantId,
      deletedAt: null,
      ...(params.effectiveBranchId
        ? { branchId: params.effectiveBranchId }
        : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(!params.canManage
        ? {
            OR: [
              { requesterUserId: params.actorUserId },
              { targetUserId: params.actorUserId },
            ],
          }
        : {}),
    },
    include: {
      requesterUser: { select: { id: true, fullName: true, email: true } },
      targetUser: { select: { id: true, fullName: true, email: true } },
      requesterSlot: {
        include: {
          shift: {
            include: {
              type: { select: { id: true, name: true } },
              wing: { select: { id: true, name: true } },
            },
          },
        },
      },
      targetSlot: {
        include: {
          shift: {
            include: {
              type: { select: { id: true, name: true } },
              wing: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export interface SwapSlotWithShift extends SwapSlotDescriptor {
  requiresNmcPin: boolean;
  requiresMedsCompetent: boolean;
  shift: {
    id: string;
    startTime: Date;
    endTime: Date;
    shiftCategory: string;
    careType: string | null;
  };
}

export function buildSwapComplianceSlotPayload(
  slot: SwapSlotWithShift,
  excludedShiftId: string,
) {
  return {
    shiftId: excludedShiftId,
    startTime: slot.shift.startTime,
    endTime: slot.shift.endTime,
    shiftCategory: slot.shift.shiftCategory,
    careType: slot.shift.careType,
    operationalRole: slot.operationalRole,
    requiresNmcPin: slot.requiresNmcPin,
    requiresMedsCompetent: slot.requiresMedsCompetent,
    residentIds: slot.assignedResidentIds,
  };
}

export async function evaluateBothSidesOfSwap(params: {
  tenantId: string;
  branchId: string;
  requesterUserId: string;
  targetUserId: string;
  requesterSlot: SwapSlotWithShift;
  targetSlot: SwapSlotWithShift | null;
  complianceService: RotaComplianceService;
}) {
  const targetStaff = await params.complianceService.evaluateCandidate({
    tenantId: params.tenantId,
    branchId: params.branchId,
    userId: params.targetUserId,
    slot: buildSwapComplianceSlotPayload(
      params.requesterSlot,
      params.targetSlot?.shiftId ?? params.requesterSlot.shiftId,
    ),
  });
  const requesterStaff = params.targetSlot
    ? await params.complianceService.evaluateCandidate({
        tenantId: params.tenantId,
        branchId: params.branchId,
        userId: params.requesterUserId,
        slot: buildSwapComplianceSlotPayload(
          params.targetSlot,
          params.requesterSlot.shiftId,
        ),
      })
    : null;
  return { targetStaff, requesterStaff };
}

export async function enforceBothSidesOfSwap(params: {
  tenantId: string;
  branchId: string;
  requesterUserId: string;
  targetUserId: string | null;
  requesterSlot: SwapSlotWithShift;
  targetSlot: SwapSlotWithShift | null;
  actor: AuthenticatedUser;
  overrideReason?: string;
  complianceService: RotaComplianceService;
}): Promise<{
  targetEnforced: EnforcedComplianceOutcome | null;
  requesterEnforced: EnforcedComplianceOutcome | null;
}> {
  const targetEnforced = params.targetUserId
    ? await params.complianceService.enforceCompliance({
        tenantId: params.tenantId,
        branchId: params.branchId,
        userId: params.targetUserId,
        actor: params.actor,
        overrideReason: params.overrideReason,
        contextLabel: 'Shift Swap (Target Worker)',
        slot: buildSwapComplianceSlotPayload(
          params.requesterSlot,
          params.targetSlot?.shiftId ?? params.requesterSlot.shiftId,
        ),
      })
    : null;

  const requesterEnforced = params.targetSlot
    ? await params.complianceService.enforceCompliance({
        tenantId: params.tenantId,
        branchId: params.branchId,
        userId: params.requesterUserId,
        actor: params.actor,
        overrideReason: params.overrideReason,
        contextLabel: 'Shift Swap (Requester Worker)',
        slot: buildSwapComplianceSlotPayload(
          params.targetSlot,
          params.requesterSlot.shiftId,
        ),
      })
    : null;

  return { targetEnforced, requesterEnforced };
}

export interface SwapSlotDescriptor {
  id: string;
  shiftId: string;
  branchId: string;
  operationalRole: string;
  assignedUserId: string | null;
  assignedResidentIds: string[];
  assignedRoomIds: string[];
}

/**
 * Atomically executes a manager-approved peer Swap or Cover inside a single
 * Prisma transaction, soft-deleting previous ShiftAssignment rows before
 * inserting new rows (exercising partial unique index `ShiftAssignment_active_slotId_key`).
 */
export async function executeApprovedSwapTx(params: {
  swapId: string;
  tenantId: string;
  branchId: string;
  requestType: string;
  requesterUserId: string;
  targetUserId: string | null;
  requesterSlot: SwapSlotDescriptor;
  targetSlot: SwapSlotDescriptor | null;
  targetEnforced: EnforcedComplianceOutcome | null;
  requesterEnforced: EnforcedComplianceOutcome | null;
  dto: ReviewShiftSwapManagerDTO;
  actor: AuthenticatedUser;
}) {
  const {
    swapId,
    tenantId,
    branchId,
    requestType,
    requesterUserId,
    targetUserId,
    requesterSlot,
    targetSlot,
    targetEnforced,
    requesterEnforced,
    dto,
    actor,
  } = params;

  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const lock = await tx.shiftSwapRequest.updateMany({
      where: { id: swapId, status: 'PendingManager', deletedAt: null },
      data: {
        status: 'Approved',
        managerReviewedById: actor.userId,
        managerReviewedAt: now,
        managerNote: dto.managerNote ?? null,
        updatedById: actor.userId,
      },
    });
    if (lock.count === 0) {
      throw new ConflictException(
        'Shift swap request was already reviewed concurrently.',
      );
    }

    // Soft-delete existing active assignments on affected slot(s)
    await tx.shiftAssignment.updateMany({
      where: { slotId: requesterSlot.id, deletedAt: null },
      data: { deletedAt: now, deletedById: actor.userId },
    });
    if (targetSlot) {
      await tx.shiftAssignment.updateMany({
        where: { slotId: targetSlot.id, deletedAt: null },
        data: { deletedAt: now, deletedById: actor.userId },
      });
    }

    if (requestType === 'Cover' && !targetUserId) {
      // Open cover: release requester's slot back to Open
      await tx.shiftRoleSlot.update({
        where: { id: requesterSlot.id },
        data: {
          slotStatus: 'Open',
          assignedUserId: null,
          updatedById: actor.userId,
        },
      });
    } else if (targetUserId && targetEnforced) {
      // Assign targetUser onto requesterSlot
      await tx.shiftRoleSlot.update({
        where: { id: requesterSlot.id },
        data: {
          slotStatus: 'Assigned',
          assignedUserId: targetUserId,
          complianceSnapshot: targetEnforced.complianceSnapshot,
          overrideReason: targetEnforced.overrideReason,
          overrideById: targetEnforced.overrideById,
          flagCompliance: targetEnforced.flagCompliance,
          updatedById: actor.userId,
        },
      });
      await tx.shiftAssignment.create({
        data: {
          tenantId,
          branchId,
          shiftId: requesterSlot.shiftId,
          userId: targetUserId,
          slotId: requesterSlot.id,
          role: requesterSlot.operationalRole,
          operationalRole: requesterSlot.operationalRole,
          assignedResidentIds: requesterSlot.assignedResidentIds,
          assignedRoomIds: requesterSlot.assignedRoomIds,
          complianceSnapshot: targetEnforced.complianceSnapshot,
          overrideReason: targetEnforced.overrideReason,
          overrideById: targetEnforced.overrideById,
          flagCompliance: targetEnforced.flagCompliance,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });

      // For a direct Swap, assign requesterUser onto targetSlot
      if (targetSlot && requesterEnforced) {
        await tx.shiftRoleSlot.update({
          where: { id: targetSlot.id },
          data: {
            slotStatus: 'Assigned',
            assignedUserId: requesterUserId,
            complianceSnapshot: requesterEnforced.complianceSnapshot,
            overrideReason: requesterEnforced.overrideReason,
            overrideById: requesterEnforced.overrideById,
            flagCompliance: requesterEnforced.flagCompliance,
            updatedById: actor.userId,
          },
        });
        await tx.shiftAssignment.create({
          data: {
            tenantId,
            branchId,
            shiftId: targetSlot.shiftId,
            userId: requesterUserId,
            slotId: targetSlot.id,
            role: targetSlot.operationalRole,
            operationalRole: targetSlot.operationalRole,
            assignedResidentIds: targetSlot.assignedResidentIds,
            assignedRoomIds: targetSlot.assignedRoomIds,
            complianceSnapshot: requesterEnforced.complianceSnapshot,
            overrideReason: requesterEnforced.overrideReason,
            overrideById: requesterEnforced.overrideById,
            flagCompliance: requesterEnforced.flagCompliance,
            createdById: actor.userId,
            updatedById: actor.userId,
          },
        });
      }
    }

    return tx.shiftSwapRequest.findUnique({ where: { id: swapId } });
  });
}
