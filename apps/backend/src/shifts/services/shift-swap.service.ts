import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  CreateShiftSwapRequestDTO,
  RespondShiftSwapPeerDTO,
  ReviewShiftSwapManagerDTO,
} from '@repo/schema';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { NotificationsService } from '../../notifications/notifications.service';
import { AccessClient } from '../../auth-access/integration/access-client';
import { RotaComplianceService } from './rota-compliance.service';
import { RotaPeriodService } from './rota-period.service';
import { hasRotaPermission } from './rota-auth.helper';
import {
  enforceBothSidesOfSwap,
  evaluateBothSidesOfSwap,
  executeApprovedSwapTx,
  queryShiftSwapList,
} from './shift-swap-tx.helper';
import {
  loadSwapWithSlotsOrThrow,
  notifySwapApprovedParties,
  notifySwapPeerRequested,
  validateAndResolveSwapCreateSlots,
} from './shift-swap-notify.helper';

@Injectable()
export class ShiftSwapService {
  constructor(
    private readonly complianceService: RotaComplianceService,
    private readonly periodService: RotaPeriodService,
    private readonly auditService: AuditService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly access?: AccessClient,
  ) {}

  async list(
    tenantId: string,
    actor: AuthenticatedUser,
    filters?: { branchId?: string; status?: string },
  ) {
    const canManage =
      (await hasRotaPermission(actor, 'rota.manageRequests', this.access)) ||
      (await hasRotaPermission(actor, 'rota.read', this.access));

    const effectiveBranchId = canManage
      ? (actor.activeBranchId ?? filters?.branchId)
      : undefined;

    return queryShiftSwapList({
      tenantId,
      actorUserId: actor.userId,
      canManage,
      effectiveBranchId,
      status: filters?.status,
    });
  }

  private emitSwapAudit(
    actionType: string,
    entityId: string,
    tenantId: string,
    userId: string,
    newValue: unknown,
  ): void {
    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType,
      entityType: 'ShiftSwapRequest',
      entityId,
      tenantId,
      userId,
      newValue: toJsonValue(newValue) as Record<string, unknown>,
    });
  }

  async create(
    tenantId: string,
    actor: AuthenticatedUser,
    dto: CreateShiftSwapRequestDTO,
  ) {
    const { requesterSlot, resolvedTargetUserId } =
      await validateAndResolveSwapCreateSlots(tenantId, actor.userId, dto);

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      requesterSlot.branchId,
      requesterSlot.shift.startTime,
      requesterSlot.shift.endTime,
    );

    const initialStatus = resolvedTargetUserId
      ? 'PendingPeer'
      : 'PendingManager';

    const created = await prisma.shiftSwapRequest.create({
      data: {
        tenantId,
        branchId: requesterSlot.branchId,
        requesterUserId: actor.userId,
        requesterSlotId: requesterSlot.id,
        targetUserId: resolvedTargetUserId,
        targetSlotId: dto.targetSlotId ?? null,
        requestType: dto.requestType,
        status: initialStatus,
        reason: dto.reason ?? null,
        createdById: actor.userId,
        updatedById: actor.userId,
      },
    });

    notifySwapPeerRequested({
      notificationsService: this.notificationsService,
      tenantId,
      branchId: requesterSlot.branchId,
      targetUserId: resolvedTargetUserId,
      actorName: actor.fullName || 'A colleague',
      requestType: dto.requestType,
      operationalRole: requesterSlot.operationalRole,
      swapId: created.id,
    });

    this.emitSwapAudit(
      'SHIFT_SWAP_REQUESTED',
      created.id,
      tenantId,
      actor.userId,
      created,
    );

    return created;
  }

  async respondAsPeer(
    id: string,
    tenantId: string,
    actor: AuthenticatedUser,
    dto: RespondShiftSwapPeerDTO,
  ) {
    const swap = await loadSwapWithSlotsOrThrow(id, tenantId);
    if (swap.status !== 'PendingPeer') {
      throw new BadRequestException(
        'This shift swap request is not awaiting peer response.',
      );
    }
    if (swap.targetUserId !== actor.userId) {
      throw new ForbiddenException(
        'Only the targeted peer staff member can respond to this request.',
      );
    }

    if (!dto.accept) {
      const rejected = await prisma.shiftSwapRequest.update({
        where: { id: swap.id },
        data: {
          status: 'Rejected',
          managerNote: dto.note ?? 'Declined by peer',
          updatedById: actor.userId,
        },
      });
      this.emitSwapAudit(
        'SHIFT_SWAP_PEER_DECLINED',
        swap.id,
        tenantId,
        actor.userId,
        rejected,
      );
      return rejected;
    }

    const warnings = await evaluateBothSidesOfSwap({
      tenantId,
      branchId: swap.branchId,
      requesterUserId: swap.requesterUserId,
      targetUserId: actor.userId,
      requesterSlot: swap.requesterSlot,
      targetSlot: swap.targetSlot,
      complianceService: this.complianceService,
    });

    const updated = await prisma.shiftSwapRequest.update({
      where: { id: swap.id },
      data: {
        status: 'PendingManager',
        peerAcceptedAt: new Date(),
        complianceWarnings: toJsonValue(warnings),
        updatedById: actor.userId,
      },
    });

    this.emitSwapAudit(
      'SHIFT_SWAP_PEER_ACCEPTED',
      swap.id,
      tenantId,
      actor.userId,
      updated,
    );
    return updated;
  }

  async reviewByManager(
    id: string,
    tenantId: string,
    actor: AuthenticatedUser,
    dto: ReviewShiftSwapManagerDTO,
  ) {
    const swap = await loadSwapWithSlotsOrThrow(id, tenantId);
    if (swap.status !== 'PendingManager') {
      throw new BadRequestException(
        'Only swap requests in PendingManager status can be reviewed by a manager.',
      );
    }

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      swap.branchId,
      swap.requesterSlot.shift.startTime,
      swap.requesterSlot.shift.endTime,
    );
    if (swap.targetSlot) {
      await this.periodService.assertPeriodNotLocked(
        tenantId,
        swap.branchId,
        swap.targetSlot.shift.startTime,
        swap.targetSlot.shift.endTime,
      );
    }

    if (dto.decision === 'Rejected') {
      const rejected = await prisma.shiftSwapRequest.update({
        where: { id: swap.id },
        data: {
          status: 'Rejected',
          managerReviewedById: actor.userId,
          managerReviewedAt: new Date(),
          managerNote: dto.managerNote ?? null,
          updatedById: actor.userId,
        },
      });
      this.emitSwapAudit(
        'SHIFT_SWAP_REJECTED',
        swap.id,
        tenantId,
        actor.userId,
        rejected,
      );
      return rejected;
    }

    const { targetEnforced, requesterEnforced } = await enforceBothSidesOfSwap({
      tenantId,
      branchId: swap.branchId,
      requesterUserId: swap.requesterUserId,
      targetUserId: swap.targetUserId,
      requesterSlot: swap.requesterSlot,
      targetSlot: swap.targetSlot,
      actor,
      overrideReason: dto.overrideReason,
      complianceService: this.complianceService,
    });

    const approved = await executeApprovedSwapTx({
      swapId: swap.id,
      tenantId,
      branchId: swap.branchId,
      requestType: swap.requestType,
      requesterUserId: swap.requesterUserId,
      targetUserId: swap.targetUserId,
      requesterSlot: swap.requesterSlot,
      targetSlot: swap.targetSlot,
      targetEnforced,
      requesterEnforced,
      dto,
      actor,
    });

    notifySwapApprovedParties({
      notificationsService: this.notificationsService,
      tenantId,
      branchId: swap.branchId,
      requestType: swap.requestType,
      requesterUserId: swap.requesterUserId,
      targetUserId: swap.targetUserId,
    });

    this.emitSwapAudit(
      'SHIFT_SWAP_APPROVED',
      swap.id,
      tenantId,
      actor.userId,
      approved,
    );
    return approved;
  }

  async cancel(id: string, tenantId: string, actor: AuthenticatedUser) {
    const swap = await prisma.shiftSwapRequest.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!swap) throw new NotFoundException('Shift swap request not found');
    if (swap.status !== 'PendingPeer' && swap.status !== 'PendingManager') {
      throw new BadRequestException(
        'Only pending shift swap requests can be cancelled.',
      );
    }

    if (swap.requesterUserId !== actor.userId) {
      const canManage = await hasRotaPermission(
        actor,
        'rota.manageRequests',
        this.access,
      );
      if (!canManage) {
        throw new ForbiddenException(
          'Only the requester or a rota manager can cancel this swap request.',
        );
      }
    }

    const cancelled = await prisma.shiftSwapRequest.update({
      where: { id: swap.id },
      data: { status: 'Cancelled', updatedById: actor.userId },
    });

    this.emitSwapAudit(
      'SHIFT_SWAP_CANCELLED',
      swap.id,
      tenantId,
      actor.userId,
      cancelled,
    );
    return cancelled;
  }
}
