import { prisma, Prisma } from '@repo/db';
import type {
  CreateShiftScheduleDTO,
  UpdateShiftScheduleDTO,
} from '@repo/schema';
import { mapLegacyCareTypeToCategory } from '@repo/rota-engine';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import {
  RotaComplianceService,
  type EnforcedComplianceOutcome,
} from './rota-compliance.service';
import {
  buildSlotDraftsFromCreateDto,
  cleanNullableId,
} from './shift-crud.helper';

const USER_SUMMARY_SELECT = {
  id: true,
  fullName: true,
  email: true,
  role: { select: { name: true } },
};

export const SHIFT_FULL_INCLUDE = {
  type: true,
  wing: { select: { id: true, name: true, careSettingOverride: true } },
  scheme: { select: { id: true, name: true } },
  slots: {
    where: { deletedAt: null },
    orderBy: { slotIndex: 'asc' as const },
    include: {
      assignedUser: { select: USER_SUMMARY_SELECT },
      agencyBookings: {
        where: { deletedAt: null, status: { not: 'Cancelled' } },
        take: 1,
      },
      openOffers: {
        where: { deletedAt: null, status: { in: ['Open', 'Claimed'] } },
      },
    },
  },
  assignments: {
    where: { deletedAt: null },
    include: { user: { select: USER_SUMMARY_SELECT } },
  },
  staffLogs: { orderBy: { createdAt: 'desc' as const } },
  shiftHandovers: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' as const },
    include: { authorUser: { select: { id: true, fullName: true } } },
  },
} satisfies Prisma.ShiftInclude;

export function buildShiftUpdateData(params: {
  dto: UpdateShiftScheduleDTO;
  nextStart: Date;
  nextEnd: Date;
  nextCategory: string;
  nextTargetResidents: string[];
  timingChanged: boolean;
  actorUserId: string;
}): Prisma.ShiftUncheckedUpdateInput {
  const { dto, nextStart, nextEnd, nextCategory, nextTargetResidents } = params;
  const data: Prisma.ShiftUncheckedUpdateInput = {
    updatedById: params.actorUserId,
  };
  if (dto.typeId !== undefined) data.typeId = cleanNullableId(dto.typeId);
  if (dto.wingId !== undefined || dto.unitId !== undefined) {
    data.wingId = cleanNullableId(dto.wingId ?? dto.unitId);
  }
  if (dto.schemeId !== undefined) data.schemeId = cleanNullableId(dto.schemeId);
  if (dto.roomId !== undefined) data.roomId = cleanNullableId(dto.roomId);
  if (dto.startTime !== undefined) data.startTime = nextStart;
  if (dto.endTime !== undefined) data.endTime = nextEnd;
  if (dto.status !== undefined) data.status = dto.status;
  if (dto.careType !== undefined) data.careType = dto.careType;
  if (dto.shiftCategory !== undefined || dto.careType !== undefined) {
    data.shiftCategory = nextCategory;
  }
  if (dto.shiftBand !== undefined) data.shiftBand = dto.shiftBand;
  if (dto.shiftWindow !== undefined) data.shiftWindow = dto.shiftWindow;
  if (dto.durationHours !== undefined) {
    data.durationHours = dto.durationHours;
  } else if (params.timingChanged) {
    data.durationHours =
      Math.round(
        ((nextEnd.getTime() - nextStart.getTime()) / 3_600_000) * 100,
      ) / 100;
  }
  if (dto.requiredHeadcount != null) {
    data.requiredHeadcount = dto.requiredHeadcount;
  }
  if (dto.breakDurationMinutes != null) {
    data.breakDurationMinutes = dto.breakDurationMinutes;
  }
  if (dto.isBreakPaid !== undefined) data.isBreakPaid = dto.isBreakPaid;
  if (dto.isSleepIn !== undefined) data.isSleepIn = dto.isSleepIn;
  if (dto.cancellationReason !== undefined) {
    data.cancellationReason = dto.cancellationReason;
  }
  if (dto.targetResidentIds !== undefined || dto.residentIds !== undefined) {
    data.targetResidentIds = nextTargetResidents;
  }
  if (dto.notes !== undefined) data.notes = dto.notes;
  return data;
}

function buildComplianceFields(comp?: EnforcedComplianceOutcome) {
  return {
    complianceSnapshot: comp?.complianceSnapshot ?? undefined,
    overrideReason: comp?.overrideReason ?? null,
    overrideById: comp?.overrideById ?? null,
    flagCompliance: comp?.flagCompliance ?? false,
  };
}

export interface ExistingSlotForUpdate {
  id: string;
  slotStatus: string;
  agencyBookingId: string | null;
  assignedUserId: string | null;
}

export async function replaceShiftSlotsOnUpdate(params: {
  shiftId: string;
  tenantId: string;
  branchId: string;
  nextStart: Date;
  nextEnd: Date;
  nextCategory: string;
  careType: string | null;
  breakDurationMinutes: number;
  isBreakPaid: boolean;
  isSleepIn: boolean;
  targetResidentIds: string[];
  existingSlots?: ExistingSlotForUpdate[];
  dto: UpdateShiftScheduleDTO;
  actor: AuthenticatedUser;
  complianceService: RotaComplianceService;
}): Promise<void> {
  const {
    shiftId,
    tenantId,
    branchId,
    nextStart,
    nextEnd,
    nextCategory,
    careType,
    breakDurationMinutes,
    isBreakPaid,
    isSleepIn,
    targetResidentIds,
    existingSlots = [],
    dto,
    actor,
    complianceService,
  } = params;

  const syntheticCreate: CreateShiftScheduleDTO = {
    startTime: nextStart,
    endTime: nextEnd,
    status: dto.status ?? 'Draft',
    careType,
    shiftCategory:
      (nextCategory as CreateShiftScheduleDTO['shiftCategory']) ??
      mapLegacyCareTypeToCategory(careType),
    requiredHeadcount: dto.requiredHeadcount ?? undefined,
    userIds: dto.userIds ?? [],
    residentIds: targetResidentIds,
    slots: dto.slots,
    overrideReason: dto.overrideReason,
  };
  const drafts = buildSlotDraftsFromCreateDto(
    syntheticCreate,
    targetResidentIds,
  );
  const existingById = new Map(existingSlots.map((s) => [s.id, s]));
  const complianceMap = new Map<number, EnforcedComplianceOutcome>();

  for (const draft of drafts) {
    if (!draft.assignedUserId) continue;
    const enforced = await complianceService.enforceCompliance({
      tenantId,
      branchId,
      userId: draft.assignedUserId,
      actor,
      overrideReason: draft.overrideReason,
      contextLabel: `Update Shift (${draft.operationalRole})`,
      slot: {
        shiftId,
        startTime: nextStart,
        endTime: nextEnd,
        shiftCategory: nextCategory,
        careType,
        operationalRole: draft.operationalRole,
        requiresNmcPin: draft.requiresNmcPin,
        requiresMedsCompetent: draft.requiresMedsCompetent,
        breakDurationMinutes,
        isBreakPaid,
        isSleepIn,
        residentIds: draft.assignedResidentIds,
      },
    });
    complianceMap.set(draft.slotIndex, enforced);
  }

  const keptSlotIds = new Set(
    drafts
      .map((d) => d.id)
      .filter((id): id is string => Boolean(id && existingById.has(id))),
  );
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.shiftAssignment.updateMany({
      where: { shiftId, deletedAt: null },
      data: { deletedAt: now, deletedById: actor.userId },
    });
    await tx.shiftRoleSlot.updateMany({
      where: {
        shiftId,
        deletedAt: null,
        ...(keptSlotIds.size > 0 ? { id: { notIn: [...keptSlotIds] } } : {}),
      },
      data: {
        slotStatus: 'Cancelled',
        deletedAt: now,
        deletedById: actor.userId,
      },
    });

    for (const draft of drafts) {
      const comp = complianceMap.get(draft.slotIndex);
      const matched = draft.id ? existingById.get(draft.id) : undefined;
      const preserveSpecialStatus =
        matched &&
        !draft.assignedUserId &&
        (matched.slotStatus === 'AgencyBooked' ||
          matched.slotStatus === 'Offered');
      const nextStatus = draft.assignedUserId
        ? 'Assigned'
        : preserveSpecialStatus
          ? matched.slotStatus
          : draft.slotStatus;
      const sharedData = {
        operationalRole: draft.operationalRole,
        slotIndex: draft.slotIndex,
        slotStatus: nextStatus,
        isNurseInCharge: draft.isNurseInCharge,
        isShiftLeader: draft.isShiftLeader,
        isSupernumerary: draft.isSupernumerary,
        requiresNmcPin: draft.requiresNmcPin,
        requiresMedsCompetent: draft.requiresMedsCompetent,
        assignedUserId: draft.assignedUserId,
        agencyBookingId: preserveSpecialStatus ? matched.agencyBookingId : null,
        assignedResidentIds: draft.assignedResidentIds,
        assignedRoomIds: draft.assignedRoomIds,
        ...buildComplianceFields(comp),
        updatedById: actor.userId,
      };
      const savedSlot = matched
        ? await tx.shiftRoleSlot.update({
            where: { id: matched.id },
            data: sharedData,
          })
        : await tx.shiftRoleSlot.create({
            data: {
              tenantId,
              branchId,
              shiftId,
              ...sharedData,
              createdById: actor.userId,
            },
          });
      if (draft.assignedUserId) {
        await tx.shiftAssignment.create({
          data: {
            tenantId,
            branchId,
            shiftId,
            userId: draft.assignedUserId,
            slotId: savedSlot.id,
            role: draft.operationalRole,
            operationalRole: draft.operationalRole,
            assignedResidentIds: draft.assignedResidentIds,
            assignedRoomIds: draft.assignedRoomIds,
            ...buildComplianceFields(comp),
            createdById: actor.userId,
            updatedById: actor.userId,
          },
        });
      }
    }
  });
}

export async function validateExistingSlotsComplianceOnTimingChange(params: {
  shiftId: string;
  tenantId: string;
  branchId: string;
  nextStart: Date;
  nextEnd: Date;
  nextCategory: string;
  careType: string | null;
  breakDurationMinutes: number;
  isBreakPaid: boolean;
  isSleepIn: boolean;
  targetResidentIds: string[];
  overrideReason?: string | null;
  slots: Array<{
    assignedUserId: string | null;
    operationalRole: string;
    requiresNmcPin: boolean;
    requiresMedsCompetent: boolean;
  }>;
  actor: AuthenticatedUser;
  complianceService: RotaComplianceService;
}): Promise<void> {
  for (const slot of params.slots) {
    if (!slot.assignedUserId) continue;
    await params.complianceService.enforceCompliance({
      tenantId: params.tenantId,
      branchId: params.branchId,
      userId: slot.assignedUserId,
      actor: params.actor,
      overrideReason: params.overrideReason,
      contextLabel: 'Update Shift Timing',
      slot: {
        shiftId: params.shiftId,
        startTime: params.nextStart,
        endTime: params.nextEnd,
        shiftCategory: params.nextCategory,
        careType: params.careType,
        operationalRole: slot.operationalRole,
        requiresNmcPin: slot.requiresNmcPin,
        requiresMedsCompetent: slot.requiresMedsCompetent,
        breakDurationMinutes: params.breakDurationMinutes,
        isBreakPaid: params.isBreakPaid,
        isSleepIn: params.isSleepIn,
        residentIds: params.targetResidentIds,
      },
    });
  }
}
