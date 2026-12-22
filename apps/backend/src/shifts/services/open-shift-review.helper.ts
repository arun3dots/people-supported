import { ConflictException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type { ReviewOpenShiftOfferDTO } from '@repo/schema';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import type { NotificationsService } from '../../notifications/notifications.service';
import type {
  EnforcedComplianceOutcome,
  RotaComplianceService,
} from './rota-compliance.service';

export function buildOpenOfferComplianceSlot(offer: {
  shiftId: string;
  slot: {
    operationalRole: string;
    requiresNmcPin: boolean;
    requiresMedsCompetent: boolean;
    assignedResidentIds: string[];
  };
  shift: {
    startTime: Date;
    endTime: Date;
    shiftCategory: string;
    careType: string | null;
    targetResidentIds: string[];
  };
}) {
  return {
    shiftId: offer.shiftId,
    startTime: offer.shift.startTime,
    endTime: offer.shift.endTime,
    shiftCategory: offer.shift.shiftCategory,
    careType: offer.shift.careType,
    operationalRole: offer.slot.operationalRole,
    requiresNmcPin: offer.slot.requiresNmcPin,
    requiresMedsCompetent: offer.slot.requiresMedsCompetent,
    residentIds:
      offer.slot.assignedResidentIds.length > 0
        ? offer.slot.assignedResidentIds
        : offer.shift.targetResidentIds,
  };
}

export async function notifyEligiblePoolForOpenOffer(params: {
  tenantId: string;
  branchId: string;
  offerId: string;
  channel: string;
  targetUserId: string | null;
  slot: {
    id: string;
    shiftId: string;
    operationalRole: string;
    requiresNmcPin: boolean;
    requiresMedsCompetent: boolean;
    assignedResidentIds: string[];
    shift: {
      startTime: Date;
      endTime: Date;
      shiftCategory: string;
      careType: string | null;
      targetResidentIds: string[];
      wing: { name: string } | null;
    };
  };
  complianceService: RotaComplianceService;
  notificationsService?: NotificationsService;
}): Promise<number> {
  const {
    tenantId,
    branchId,
    offerId,
    channel,
    targetUserId,
    slot,
    complianceService,
    notificationsService,
  } = params;

  const candidates = await prisma.user.findMany({
    where: {
      tenantId,
      isActive: true,
      deletedAt: null,
      ...(targetUserId
        ? { id: targetUserId }
        : {
            branches: { some: { branchId } },
            ...(channel === 'BankPool'
              ? { profile: { isBankStaff: true } }
              : {}),
          }),
    },
    select: { id: true },
  });

  let notified = 0;
  for (const candidate of candidates) {
    const evalRes = await complianceService.evaluateCandidate({
      tenantId,
      branchId,
      userId: candidate.id,
      slot: {
        shiftId: slot.shiftId,
        startTime: slot.shift.startTime,
        endTime: slot.shift.endTime,
        shiftCategory: slot.shift.shiftCategory,
        careType: slot.shift.careType,
        operationalRole: slot.operationalRole,
        requiresNmcPin: slot.requiresNmcPin,
        requiresMedsCompetent: slot.requiresMedsCompetent,
        residentIds:
          slot.assignedResidentIds.length > 0
            ? slot.assignedResidentIds
            : slot.shift.targetResidentIds,
      },
    });
    if (evalRes.hardBlocks.length > 0) continue;
    notified++;
    if (notificationsService) {
      void notificationsService.triggerAlert({
        tenantId,
        branchId,
        recipientId: candidate.id,
        title: `Open Shift Available: ${slot.operationalRole}`,
        message: `An open ${slot.operationalRole} shift at ${slot.shift.wing?.name || 'your branch'} on ${slot.shift.startTime.toLocaleDateString('en-GB')} is available to claim.`,
        category: 'ROTA',
        priority: 'Medium',
        actionUrl: '/carer/rota',
        metadata: { openShiftOfferId: offerId, slotId: slot.id },
      });
    }
  }
  return notified;
}

export async function reviewOpenShiftOfferTx(params: {
  offerId: string;
  tenantId: string;
  branchId: string;
  slotId: string;
  shiftId: string;
  claimedUserId: string;
  slotMeta: {
    operationalRole: string;
    assignedResidentIds: string[];
    assignedRoomIds: string[];
  };
  dto: ReviewOpenShiftOfferDTO;
  enforced: EnforcedComplianceOutcome | null;
  actor: AuthenticatedUser;
}) {
  const {
    offerId,
    tenantId,
    branchId,
    slotId,
    shiftId,
    claimedUserId,
    slotMeta,
    dto,
    enforced,
    actor,
  } = params;
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const lockClaim = await tx.openShiftOffer.updateMany({
      where: { id: offerId, status: 'Claimed', deletedAt: null },
      data: {
        status: dto.decision,
        reviewedById: actor.userId,
        reviewedAt: now,
        reviewNote: dto.reviewNote ?? null,
        updatedById: actor.userId,
      },
    });
    if (lockClaim.count === 0) {
      throw new ConflictException(
        'Open shift offer was already reviewed concurrently.',
      );
    }

    if (dto.decision === 'Approved' && enforced) {
      const slotGuard = await tx.shiftRoleSlot.updateMany({
        where: {
          id: slotId,
          slotStatus: { in: ['Open', 'Offered'] },
          deletedAt: null,
        },
        data: {
          slotStatus: 'Assigned',
          assignedUserId: claimedUserId,
          agencyBookingId: null,
          complianceSnapshot: enforced.complianceSnapshot,
          overrideReason: enforced.overrideReason,
          overrideById: enforced.overrideById,
          flagCompliance: enforced.flagCompliance,
          updatedById: actor.userId,
        },
      });
      if (slotGuard.count === 0) {
        throw new ConflictException(
          'Slot is no longer open and cannot be assigned.',
        );
      }

      await tx.shiftAssignment.updateMany({
        where: { slotId, deletedAt: null },
        data: { deletedAt: now, deletedById: actor.userId },
      });
      await tx.shiftAssignment.create({
        data: {
          tenantId,
          branchId,
          shiftId,
          userId: claimedUserId,
          slotId,
          role: slotMeta.operationalRole,
          operationalRole: slotMeta.operationalRole,
          assignedResidentIds: slotMeta.assignedResidentIds,
          assignedRoomIds: slotMeta.assignedRoomIds,
          complianceSnapshot: enforced.complianceSnapshot,
          overrideReason: enforced.overrideReason,
          overrideById: enforced.overrideById,
          flagCompliance: enforced.flagCompliance,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });
      await tx.openShiftOffer.updateMany({
        where: {
          slotId,
          id: { not: offerId },
          status: { in: ['Open', 'Claimed'] },
          deletedAt: null,
        },
        data: { status: 'Expired', updatedById: actor.userId },
      });
    } else {
      const otherActive = await tx.openShiftOffer.count({
        where: {
          slotId,
          id: { not: offerId },
          status: { in: ['Open', 'Claimed'] },
          deletedAt: null,
        },
      });
      if (otherActive === 0) {
        await tx.shiftRoleSlot.update({
          where: { id: slotId },
          data: { slotStatus: 'Open', updatedById: actor.userId },
        });
      }
    }

    return tx.openShiftOffer.findUnique({ where: { id: offerId } });
  });
}

export async function filterEligibleOpenOffersForUser(params: {
  tenantId: string;
  userId: string;
  branchIds?: string[];
  complianceService: RotaComplianceService;
}) {
  const { tenantId, userId, branchIds, complianceService } = params;
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId, isActive: true, deletedAt: null },
    select: {
      id: true,
      profile: { select: { isBankStaff: true } },
      branches: { select: { branchId: true } },
    },
  });
  if (!user) return [];

  const allowedBranchIds =
    branchIds && branchIds.length > 0
      ? branchIds
      : user.branches.map((b) => b.branchId);
  const isBank = Boolean(user.profile?.isBankStaff);
  const now = new Date();

  const offers = await prisma.openShiftOffer.findMany({
    where: {
      tenantId,
      ...(allowedBranchIds.length > 0
        ? { branchId: { in: allowedBranchIds } }
        : {}),
      status: 'Open',
      deletedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      shift: {
        deletedAt: null,
        status: { not: 'Cancelled' },
        startTime: { gt: now },
      },
      slot: { deletedAt: null, slotStatus: { in: ['Open', 'Offered'] } },
    },
    include: {
      slot: true,
      shift: {
        include: {
          type: { select: { id: true, name: true } },
          wing: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { shift: { startTime: 'asc' } },
  });

  const eligible = [];
  for (const offer of offers) {
    if (offer.channel === 'DirectOffer' && offer.targetUserId !== userId) {
      continue;
    }
    if (offer.channel === 'BankPool' && !isBank) continue;

    const evalResult = await complianceService.evaluateCandidate({
      tenantId,
      branchId: offer.branchId,
      userId,
      slot: {
        shiftId: offer.shiftId,
        startTime: offer.shift.startTime,
        endTime: offer.shift.endTime,
        shiftCategory: offer.shift.shiftCategory,
        careType: offer.shift.careType,
        operationalRole: offer.slot.operationalRole,
        requiresNmcPin: offer.slot.requiresNmcPin,
        requiresMedsCompetent: offer.slot.requiresMedsCompetent,
        breakDurationMinutes: offer.shift.breakDurationMinutes,
        isBreakPaid: offer.shift.isBreakPaid,
        isSleepIn: offer.shift.isSleepIn,
        residentIds:
          offer.slot.assignedResidentIds.length > 0
            ? offer.slot.assignedResidentIds
            : offer.shift.targetResidentIds,
      },
    });
    if (evalResult.hardBlocks.length > 0) continue;

    eligible.push({ ...offer, compliancePreview: evalResult });
  }
  return eligible;
}
