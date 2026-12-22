import { prisma, type PrismaTransactionClient } from '@repo/db';
import type {
  CreateShiftScheduleDTO,
  ShiftRoleSlotInputDTO,
} from '@repo/schema';
import {
  addUkCalendarDaysToKey,
  formatUkTimeHHmm,
  getUkDayOfWeek,
  isRnOperationalRole,
  mapLegacyCareTypeToCategory,
  resolveShiftWindowUtc,
  toUkDateKey,
} from '@repo/rota-engine';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import type {
  EnforcedComplianceOutcome,
  RotaComplianceService,
} from './rota-compliance.service';

export async function resolveOrCreateOpenSlotForShift(params: {
  shiftId: string;
  tenantId: string;
  operationalRole: string;
  actorUserId: string;
}): Promise<string | null> {
  const shift = await prisma.shift.findFirst({
    where: { id: params.shiftId, tenantId: params.tenantId, deletedAt: null },
    include: { slots: { where: { deletedAt: null } } },
  });
  if (!shift) return null;

  const openSlot = shift.slots.find((s) => s.slotStatus === 'Open');
  if (openSlot) return openSlot.id;

  const created = await prisma.shiftRoleSlot.create({
    data: {
      tenantId: params.tenantId,
      branchId: shift.branchId,
      shiftId: shift.id,
      operationalRole: params.operationalRole,
      slotIndex: shift.slots.length + 1,
      slotStatus: 'Open',
      requiresNmcPin: isRnOperationalRole(params.operationalRole),
      assignedResidentIds: shift.targetResidentIds,
      createdById: params.actorUserId,
      updatedById: params.actorUserId,
    },
  });
  return created.id;
}

export function cleanNullableId(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'none') return null;
  return trimmed;
}

export interface ResolvedSlotDraft {
  id?: string;
  operationalRole: string;
  slotIndex: number;
  slotStatus: string;
  isNurseInCharge: boolean;
  isShiftLeader: boolean;
  isSupernumerary: boolean;
  requiresNmcPin: boolean;
  requiresMedsCompetent: boolean;
  assignedUserId: string | null;
  assignedResidentIds: string[];
  assignedRoomIds: string[];
  overrideReason: string | null;
}

export function buildSlotDraftsFromCreateDto(
  dto: CreateShiftScheduleDTO,
  defaultResidentIds: string[],
): ResolvedSlotDraft[] {
  if (dto.slots && dto.slots.length > 0) {
    return dto.slots.map((slot: ShiftRoleSlotInputDTO, index: number) => {
      const assignedUserId = cleanNullableId(slot.assignedUserId);
      const role = slot.operationalRole.trim();
      return {
        id: slot.id,
        operationalRole: role,
        slotIndex: slot.slotIndex ?? index + 1,
        slotStatus: assignedUserId ? 'Assigned' : (slot.slotStatus ?? 'Open'),
        isNurseInCharge: Boolean(slot.isNurseInCharge),
        isShiftLeader: Boolean(slot.isShiftLeader),
        isSupernumerary: Boolean(slot.isSupernumerary),
        requiresNmcPin:
          Boolean(slot.requiresNmcPin) || isRnOperationalRole(role),
        requiresMedsCompetent: Boolean(slot.requiresMedsCompetent),
        assignedUserId,
        assignedResidentIds:
          slot.assignedResidentIds && slot.assignedResidentIds.length > 0
            ? slot.assignedResidentIds
            : defaultResidentIds,
        assignedRoomIds: slot.assignedRoomIds ?? [],
        overrideReason:
          slot.overrideReason?.trim() || dto.overrideReason?.trim() || null,
      };
    });
  }

  const userIds = Array.from(
    new Set((dto.userIds ?? []).filter((id) => Boolean(cleanNullableId(id)))),
  );
  const category =
    dto.shiftCategory ?? mapLegacyCareTypeToCategory(dto.careType);
  const defaultRole =
    category === 'NursingFloor'
      ? 'RegisteredNurse'
      : category === 'ResidentialFloor'
        ? 'CareAssistant'
        : category === 'SleepIn'
          ? 'SleepInWorker'
          : category === 'WakingNight'
            ? 'WakingNightWorker'
            : 'SupportWorker';

  const requiredHeadcount = Math.max(
    dto.requiredHeadcount ?? (category === 'TwoToOne' ? 2 : 1),
    userIds.length,
    1,
  );

  const drafts: ResolvedSlotDraft[] = [];
  for (let i = 0; i < requiredHeadcount; i++) {
    const uid = userIds[i] ?? null;
    drafts.push({
      operationalRole: defaultRole,
      slotIndex: i + 1,
      slotStatus: uid ? 'Assigned' : 'Open',
      isNurseInCharge: false,
      isShiftLeader: false,
      isSupernumerary: category === 'Supernumerary',
      requiresNmcPin: isRnOperationalRole(defaultRole),
      requiresMedsCompetent: false,
      assignedUserId: uid,
      assignedResidentIds: defaultResidentIds,
      assignedRoomIds: [],
      overrideReason: dto.overrideReason?.trim() || null,
    });
  }
  return drafts;
}

/**
 * Expands a single shift window into DST-safe UK wall-clock occurrences when
 * `repeatUntil` is provided.
 */
export function expandShiftOccurrences(
  baseStart: Date,
  baseEnd: Date,
  repeatUntil?: string | Date,
  repeatDays?: number[],
): Array<{ startTime: Date; endTime: Date }> {
  if (!repeatUntil) {
    return [{ startTime: baseStart, endTime: baseEnd }];
  }

  const untilDate = new Date(repeatUntil);
  if (
    Number.isNaN(untilDate.getTime()) ||
    untilDate.getTime() < baseStart.getTime()
  ) {
    return [{ startTime: baseStart, endTime: baseEnd }];
  }

  const startDateKey = toUkDateKey(baseStart);
  const endDateKey = toUkDateKey(untilDate);
  const startHHmm = formatUkTimeHHmm(baseStart);
  const endHHmm = formatUkTimeHHmm(baseEnd);
  const dayFilter =
    repeatDays && repeatDays.length > 0 ? new Set(repeatDays) : null;

  const occurrences: Array<{ startTime: Date; endTime: Date }> = [];
  let cursor = startDateKey;
  let guard = 0;

  while (cursor <= endDateKey && guard < 120) {
    guard++;
    const dow = getUkDayOfWeek(cursor);
    if (!dayFilter || dayFilter.has(dow) || cursor === startDateKey) {
      const win = resolveShiftWindowUtc(cursor, startHHmm, endHHmm);
      occurrences.push({ startTime: win.startTime, endTime: win.endTime });
    }
    cursor = addUkCalendarDaysToKey(cursor, 1);
  }

  return occurrences.length > 0
    ? occurrences
    : [{ startTime: baseStart, endTime: baseEnd }];
}

export async function createShiftSlotsAndAssignmentsTx(params: {
  tx: PrismaTransactionClient;
  tenantId: string;
  branchId: string;
  shiftId: string;
  occIdx: number;
  slotDrafts: ResolvedSlotDraft[];
  complianceMap: Map<string, EnforcedComplianceOutcome>;
  actorUserId: string;
}): Promise<void> {
  const {
    tx,
    tenantId,
    branchId,
    shiftId,
    occIdx,
    slotDrafts,
    complianceMap,
    actorUserId,
  } = params;

  for (const draft of slotDrafts) {
    const comp = complianceMap.get(`${occIdx}:${draft.slotIndex}`);
    const createdSlot = await tx.shiftRoleSlot.create({
      data: {
        tenantId,
        branchId,
        shiftId,
        operationalRole: draft.operationalRole,
        slotIndex: draft.slotIndex,
        slotStatus: draft.assignedUserId ? 'Assigned' : draft.slotStatus,
        isNurseInCharge: draft.isNurseInCharge,
        isShiftLeader: draft.isShiftLeader,
        isSupernumerary: draft.isSupernumerary,
        requiresNmcPin: draft.requiresNmcPin,
        requiresMedsCompetent: draft.requiresMedsCompetent,
        assignedUserId: draft.assignedUserId,
        assignedResidentIds: draft.assignedResidentIds,
        assignedRoomIds: draft.assignedRoomIds,
        complianceSnapshot: comp?.complianceSnapshot ?? undefined,
        overrideReason: comp?.overrideReason ?? null,
        overrideById: comp?.overrideById ?? null,
        flagCompliance: comp?.flagCompliance ?? false,
        createdById: actorUserId,
        updatedById: actorUserId,
      },
    });

    if (draft.assignedUserId) {
      await tx.shiftAssignment.create({
        data: {
          tenantId,
          branchId,
          shiftId,
          userId: draft.assignedUserId,
          slotId: createdSlot.id,
          role: draft.operationalRole,
          operationalRole: draft.operationalRole,
          assignedResidentIds: draft.assignedResidentIds,
          assignedRoomIds: draft.assignedRoomIds,
          complianceSnapshot: comp?.complianceSnapshot ?? undefined,
          overrideReason: comp?.overrideReason ?? null,
          overrideById: comp?.overrideById ?? null,
          flagCompliance: comp?.flagCompliance ?? false,
          createdById: actorUserId,
          updatedById: actorUserId,
        },
      });
    }
  }
}

export async function enforceCreateOccurrencesCompliance(params: {
  tenantId: string;
  branchId: string;
  occurrences: Array<{ startTime: Date; endTime: Date }>;
  slotDrafts: ResolvedSlotDraft[];
  shiftCategory: string;
  careType?: string | null;
  breakDurationMinutes: number;
  isBreakPaid: boolean;
  isSleepIn: boolean;
  actor: AuthenticatedUser;
  complianceService: RotaComplianceService;
}): Promise<Map<string, EnforcedComplianceOutcome>> {
  const complianceMap = new Map<string, EnforcedComplianceOutcome>();
  for (let occIdx = 0; occIdx < params.occurrences.length; occIdx++) {
    const occ = params.occurrences[occIdx];
    for (const draft of params.slotDrafts) {
      if (!draft.assignedUserId) continue;
      const enforced = await params.complianceService.enforceCompliance({
        tenantId: params.tenantId,
        branchId: params.branchId,
        userId: draft.assignedUserId,
        actor: params.actor,
        overrideReason: draft.overrideReason,
        contextLabel: `Create Shift (${draft.operationalRole})`,
        slot: {
          startTime: occ.startTime,
          endTime: occ.endTime,
          shiftCategory: params.shiftCategory,
          careType: params.careType,
          operationalRole: draft.operationalRole,
          requiresNmcPin: draft.requiresNmcPin,
          requiresMedsCompetent: draft.requiresMedsCompetent,
          breakDurationMinutes: params.breakDurationMinutes,
          isBreakPaid: params.isBreakPaid,
          isSleepIn: params.isSleepIn,
          residentIds: draft.assignedResidentIds,
        },
      });
      complianceMap.set(`${occIdx}:${draft.slotIndex}`, enforced);
    }
  }
  return complianceMap;
}
