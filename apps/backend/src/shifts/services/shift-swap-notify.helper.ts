import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type { CreateShiftSwapRequestDTO } from '@repo/schema';
import type { NotificationsService } from '../../notifications/notifications.service';

export async function loadSwapWithSlotsOrThrow(id: string, tenantId: string) {
  const swap = await prisma.shiftSwapRequest.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      requesterSlot: { include: { shift: true } },
      targetSlot: { include: { shift: true } },
    },
  });
  if (!swap) throw new NotFoundException('Shift swap request not found');
  return swap;
}

export async function validateAndResolveSwapCreateSlots(
  tenantId: string,
  actorUserId: string,
  dto: CreateShiftSwapRequestDTO,
) {
  const requesterSlot = await prisma.shiftRoleSlot.findFirst({
    where: { id: dto.requesterSlotId, tenantId, deletedAt: null },
    include: { shift: true },
  });
  if (!requesterSlot || requesterSlot.shift.deletedAt) {
    throw new NotFoundException('Requester shift slot not found');
  }
  if (requesterSlot.assignedUserId !== actorUserId) {
    throw new ForbiddenException(
      'You can only request a swap or cover for a slot assigned to you.',
    );
  }
  if (requesterSlot.shift.status !== 'Published') {
    throw new BadRequestException(
      'Swaps and cover requests are only permitted on Published shifts.',
    );
  }

  let resolvedTargetUserId = dto.targetUserId ?? null;
  if (dto.requestType === 'Swap') {
    if (!dto.targetSlotId) {
      throw new BadRequestException(
        'targetSlotId is required for a direct peer Swap request.',
      );
    }
    const targetSlot = await prisma.shiftRoleSlot.findFirst({
      where: { id: dto.targetSlotId, tenantId, deletedAt: null },
      include: { shift: true },
    });
    if (!targetSlot || !targetSlot.assignedUserId) {
      throw new BadRequestException(
        'Target slot must exist and be assigned to a peer staff member.',
      );
    }
    if (targetSlot.assignedUserId === actorUserId) {
      throw new BadRequestException('Cannot swap a shift with yourself.');
    }
    resolvedTargetUserId = targetSlot.assignedUserId;
  }

  return { requesterSlot, resolvedTargetUserId };
}

export function notifySwapPeerRequested(params: {
  notificationsService?: NotificationsService;
  tenantId: string;
  branchId: string;
  targetUserId: string | null;
  actorName: string;
  requestType: string;
  operationalRole: string;
  swapId: string;
}): void {
  if (!params.targetUserId || !params.notificationsService) return;
  void params.notificationsService.triggerAlert({
    tenantId: params.tenantId,
    branchId: params.branchId,
    recipientId: params.targetUserId,
    title: `Shift ${params.requestType} Request`,
    message: `${params.actorName || 'A colleague'} requested to ${params.requestType.toLowerCase()} a ${params.operationalRole} shift with you.`,
    category: 'ROTA',
    priority: 'Medium',
    actionUrl: '/carer/requests',
    metadata: { shiftSwapRequestId: params.swapId },
  });
}

export function notifySwapApprovedParties(params: {
  notificationsService?: NotificationsService;
  tenantId: string;
  branchId: string;
  requestType: string;
  requesterUserId: string;
  targetUserId: string | null;
}): void {
  if (!params.notificationsService) return;
  const notifyIds = Array.from(
    new Set(
      [params.requesterUserId, params.targetUserId].filter(
        (uid): uid is string => Boolean(uid),
      ),
    ),
  );
  for (const uid of notifyIds) {
    void params.notificationsService.triggerAlert({
      tenantId: params.tenantId,
      branchId: params.branchId,
      recipientId: uid,
      title: `Shift ${params.requestType} Approved`,
      message: `Your shift ${params.requestType.toLowerCase()} request has been approved and your rota has been updated.`,
      category: 'ROTA',
      priority: 'Medium',
      actionUrl: '/carer/rota',
    });
  }
}
