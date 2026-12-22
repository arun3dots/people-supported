import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  ClaimOpenShiftDTO,
  CreateOpenShiftOfferDTO,
  ReviewOpenShiftOfferDTO,
} from '@repo/schema';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { NotificationsService } from '../../notifications/notifications.service';
import { RotaComplianceService } from './rota-compliance.service';
import { RotaPeriodService } from './rota-period.service';
import {
  buildOpenOfferComplianceSlot,
  filterEligibleOpenOffersForUser,
  notifyEligiblePoolForOpenOffer,
  reviewOpenShiftOfferTx,
} from './open-shift-review.helper';

@Injectable()
export class OpenShiftService {
  constructor(
    private readonly complianceService: RotaComplianceService,
    private readonly periodService: RotaPeriodService,
    private readonly auditService: AuditService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  async listOffers(tenantId: string, branchId: string, status?: string) {
    return prisma.openShiftOffer.findMany({
      where: {
        tenantId,
        branchId,
        deletedAt: null,
        ...(status ? { status } : {}),
      },
      include: {
        slot: true,
        shift: {
          include: {
            type: { select: { id: true, name: true } },
            wing: { select: { id: true, name: true } },
          },
        },
        targetUser: { select: { id: true, fullName: true, email: true } },
        claimedBy: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  listEligibleOffersForUser(
    tenantId: string,
    userId: string,
    branchIds?: string[],
  ) {
    return filterEligibleOpenOffersForUser({
      tenantId,
      userId,
      branchIds,
      complianceService: this.complianceService,
    });
  }

  async createOffer(
    tenantId: string,
    branchId: string,
    dto: CreateOpenShiftOfferDTO,
    actorUserId: string,
  ) {
    const slot = await prisma.shiftRoleSlot.findFirst({
      where: { id: dto.slotId, tenantId, branchId, deletedAt: null },
      include: { shift: { include: { wing: { select: { name: true } } } } },
    });
    if (!slot || slot.shift.deletedAt) {
      throw new NotFoundException('Shift role slot not found in this branch');
    }
    if (slot.slotStatus !== 'Open' && slot.slotStatus !== 'Offered') {
      throw new BadRequestException(
        `Only Open or Offered slots can be broadcast (current status: ${slot.slotStatus}).`,
      );
    }
    if (dto.channel === 'DirectOffer' && !dto.targetUserId) {
      throw new BadRequestException(
        'targetUserId is required for a DirectOffer.',
      );
    }

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      branchId,
      slot.shift.startTime,
      slot.shift.endTime,
    );

    const offer = await prisma.$transaction(async (tx) => {
      const created = await tx.openShiftOffer.create({
        data: {
          tenantId,
          branchId,
          slotId: slot.id,
          shiftId: slot.shiftId,
          targetUserId: dto.targetUserId ?? null,
          channel: dto.channel ?? 'InternalPool',
          status: 'Open',
          expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
          createdById: actorUserId,
          updatedById: actorUserId,
        },
      });
      await tx.shiftRoleSlot.update({
        where: { id: slot.id },
        data: { slotStatus: 'Offered', updatedById: actorUserId },
      });
      return created;
    });

    const eligibleNotifiedCount = await notifyEligiblePoolForOpenOffer({
      tenantId,
      branchId,
      offerId: offer.id,
      channel: offer.channel,
      targetUserId: dto.targetUserId ?? null,
      slot,
      complianceService: this.complianceService,
      notificationsService: this.notificationsService,
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'OPEN_SHIFT_BROADCAST',
      entityType: 'OpenShiftOffer',
      entityId: offer.id,
      tenantId,
      userId: actorUserId,
      metadata: { channel: offer.channel, eligibleNotifiedCount },
      newValue: toJsonValue(offer) as Record<string, unknown>,
    });

    return { ...offer, eligibleNotifiedCount };
  }

  async claimOffer(
    offerId: string,
    tenantId: string,
    userId: string,
    dto: ClaimOpenShiftDTO,
  ) {
    const offer = await prisma.openShiftOffer.findFirst({
      where: { id: offerId, tenantId, deletedAt: null },
      include: { slot: true, shift: true },
    });
    if (!offer) throw new NotFoundException('Open shift offer not found');
    if (offer.status !== 'Open') {
      throw new ConflictException(
        'This open shift offer has already been claimed or closed.',
      );
    }
    if (offer.expiresAt && offer.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('This open shift offer has expired.');
    }
    if (offer.channel === 'DirectOffer' && offer.targetUserId !== userId) {
      throw new ForbiddenException(
        'This direct shift offer was targeted to a different staff member.',
      );
    }

    const evalRes = await this.complianceService.evaluateCandidate({
      tenantId,
      branchId: offer.branchId,
      userId,
      slot: buildOpenOfferComplianceSlot(offer),
    });
    if (evalRes.hardBlocks.length > 0) {
      throw new BadRequestException({
        code: 'COMPLIANCE_HARD_BLOCK',
        message: evalRes.hardBlocks.map((b) => b.message).join(' '),
        hardBlocks: evalRes.hardBlocks,
      });
    }

    const claimed = await prisma.$transaction(async (tx) => {
      const claimAttempt = await tx.openShiftOffer.updateMany({
        where: { id: offer.id, status: 'Open', deletedAt: null },
        data: {
          status: 'Claimed',
          claimedById: userId,
          claimedAt: new Date(),
          reviewNote: dto.note ?? null,
          updatedById: userId,
        },
      });
      if (claimAttempt.count === 0) {
        throw new ConflictException(
          'This open shift offer has already been claimed by another worker.',
        );
      }
      return tx.openShiftOffer.findUnique({ where: { id: offer.id } });
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'OPEN_SHIFT_CLAIMED',
      entityType: 'OpenShiftOffer',
      entityId: offer.id,
      tenantId,
      userId,
      newValue: toJsonValue(claimed) as Record<string, unknown>,
    });

    return claimed;
  }

  async reviewOffer(
    offerId: string,
    tenantId: string,
    dto: ReviewOpenShiftOfferDTO,
    actor: AuthenticatedUser,
  ) {
    const offer = await prisma.openShiftOffer.findFirst({
      where: { id: offerId, tenantId, deletedAt: null },
      include: { slot: true, shift: true },
    });
    if (!offer) throw new NotFoundException('Open shift offer not found');
    if (offer.status !== 'Claimed' || !offer.claimedById) {
      throw new BadRequestException(
        'Only Claimed open shift offers can be reviewed.',
      );
    }

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      offer.branchId,
      offer.shift.startTime,
      offer.shift.endTime,
    );

    const enforced =
      dto.decision === 'Approved'
        ? await this.complianceService.enforceCompliance({
            tenantId,
            branchId: offer.branchId,
            userId: offer.claimedById,
            actor,
            overrideReason: dto.overrideReason,
            contextLabel: `Approve Open Shift Claim (${offer.slot.operationalRole})`,
            slot: buildOpenOfferComplianceSlot(offer),
          })
        : null;

    const updated = await reviewOpenShiftOfferTx({
      offerId: offer.id,
      tenantId,
      branchId: offer.branchId,
      slotId: offer.slotId,
      shiftId: offer.shiftId,
      claimedUserId: offer.claimedById,
      slotMeta: offer.slot,
      dto,
      enforced,
      actor,
    });

    if (this.notificationsService) {
      void this.notificationsService.triggerAlert({
        tenantId,
        branchId: offer.branchId,
        recipientId: offer.claimedById,
        title: `Open Shift Claim ${dto.decision}`,
        message: `Your claim for the ${offer.slot.operationalRole} shift has been ${dto.decision.toLowerCase()}.`,
        category: 'ROTA',
        priority: 'Medium',
        actionUrl: '/carer/rota',
      });
    }

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: `OPEN_SHIFT_${dto.decision.toUpperCase()}`,
      entityType: 'OpenShiftOffer',
      entityId: offer.id,
      tenantId,
      userId: actor.userId,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  async withdrawOffer(offerId: string, tenantId: string, actorUserId: string) {
    const offer = await prisma.openShiftOffer.findFirst({
      where: { id: offerId, tenantId, deletedAt: null },
    });
    if (!offer) throw new NotFoundException('Open shift offer not found');

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.openShiftOffer.update({
        where: { id: offer.id },
        data: { status: 'Withdrawn', updatedById: actorUserId },
      });
      const remaining = await tx.openShiftOffer.count({
        where: {
          slotId: offer.slotId,
          status: { in: ['Open', 'Claimed'] },
          deletedAt: null,
        },
      });
      if (remaining === 0) {
        await tx.shiftRoleSlot.updateMany({
          where: { id: offer.slotId, slotStatus: 'Offered' },
          data: { slotStatus: 'Open', updatedById: actorUserId },
        });
      }
      return res;
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'OPEN_SHIFT_WITHDRAWN',
      entityType: 'OpenShiftOffer',
      entityId: offer.id,
      tenantId,
      userId: actorUserId,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }
}
