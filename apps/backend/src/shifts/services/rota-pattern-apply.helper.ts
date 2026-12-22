import { prisma } from '@repo/db';
import type { PreviewApplyRotaPatternDTO } from '@repo/schema';
import type {
  ExpandedShiftSkeleton,
  ExpandRotaPatternResult,
} from '@repo/rota-engine';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { toJsonValue } from '../../common/utils/json.util';
import type { RotaComplianceService } from './rota-compliance.service';

export interface PatternHardBlockSkip {
  ukDateKey: string;
  templateSlotId: string;
  userId: string;
  reasons: string[];
}

interface SlotComplianceDecision {
  allowAssign: boolean;
  flagCompliance: boolean;
  complianceSnapshot: ReturnType<typeof toJsonValue> | null;
  overrideReason: string | null;
  overrideById: string | null;
}

export async function applyExpandedPatternShifts(params: {
  tenantId: string;
  branchId: string;
  patternId: string;
  patternName: string;
  expanded: ExpandRotaPatternResult;
  dto: PreviewApplyRotaPatternDTO;
  actor: AuthenticatedUser;
  complianceService: RotaComplianceService;
}): Promise<{
  createdShiftIds: string[];
  skippedDuplicatesCount: number;
  unassignedDueToHardBlock: PatternHardBlockSkip[];
}> {
  const {
    tenantId,
    branchId,
    patternId,
    patternName,
    expanded,
    dto,
    actor,
    complianceService,
  } = params;

  const shiftsToCreate: ExpandedShiftSkeleton[] = dto.skipDuplicates
    ? expanded.shifts.filter((s) => s.duplicateConflictShiftIds.length === 0)
    : expanded.shifts;

  const skippedDuplicatesCount = expanded.shifts.length - shiftsToCreate.length;
  const unassignedDueToHardBlock: PatternHardBlockSkip[] = [];
  const slotComplianceMap = new Map<string, SlotComplianceDecision>();

  for (const shift of shiftsToCreate) {
    for (const slot of shift.slots) {
      if (!slot.assignedUserId) continue;
      const key = `${shift.ukDateKey}:${shift.templateSlotId}:${slot.slotIndex}`;
      const slotPayload = {
        startTime: shift.startTime,
        endTime: shift.endTime,
        shiftCategory: shift.shiftCategory,
        operationalRole: slot.operationalRole,
        requiresNmcPin: slot.requiresNmcPin,
        requiresMedsCompetent: slot.requiresMedsCompetent,
        breakDurationMinutes: shift.breakDurationMinutes,
        isBreakPaid: shift.isBreakPaid,
        isSleepIn: shift.isSleepIn,
        residentIds: slot.assignedResidentIds,
      };
      const evalResult = await complianceService.evaluateCandidate({
        tenantId,
        branchId,
        userId: slot.assignedUserId,
        actorUserId: actor.userId,
        slot: slotPayload,
      });
      if (evalResult.hardBlocks.length > 0) {
        unassignedDueToHardBlock.push({
          ukDateKey: shift.ukDateKey,
          templateSlotId: shift.templateSlotId,
          userId: slot.assignedUserId,
          reasons: evalResult.hardBlocks.map((b) => b.message),
        });
        slotComplianceMap.set(key, {
          allowAssign: false,
          flagCompliance: true,
          complianceSnapshot: toJsonValue(evalResult),
          overrideReason: null,
          overrideById: null,
        });
        continue;
      }
      const enforced = await complianceService.enforceCompliance({
        tenantId,
        branchId,
        userId: slot.assignedUserId,
        actor,
        overrideReason: dto.overrideReason,
        contextLabel: `Pattern ${patternName}`,
        slot: slotPayload,
      });
      slotComplianceMap.set(key, {
        allowAssign: true,
        flagCompliance: enforced.flagCompliance,
        complianceSnapshot: enforced.complianceSnapshot,
        overrideReason: enforced.overrideReason,
        overrideById: enforced.overrideById,
      });
    }
  }

  const createdShiftIds = await prisma.$transaction(async (tx) => {
    const ids: string[] = [];
    for (const item of shiftsToCreate) {
      const durationHours =
        Math.round(
          ((item.endTime.getTime() - item.startTime.getTime()) / 3_600_000) *
            100,
        ) / 100;
      const createdShift = await tx.shift.create({
        data: {
          tenantId,
          branchId,
          typeId: item.shiftTypeId,
          wingId: item.wingId,
          schemeId: item.schemeId,
          patternId,
          startTime: item.startTime,
          endTime: item.endTime,
          shiftWindow: item.shiftWindow,
          durationHours,
          shiftCategory: item.shiftCategory,
          isSleepIn: item.isSleepIn,
          requiredHeadcount: item.requiredHeadcount,
          breakDurationMinutes: item.breakDurationMinutes,
          isBreakPaid: item.isBreakPaid,
          targetResidentIds: item.targetResidentIds,
          status: dto.publishImmediately ? 'Published' : 'Draft',
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });
      ids.push(createdShift.id);

      for (const slot of item.slots) {
        const key = `${item.ukDateKey}:${item.templateSlotId}:${slot.slotIndex}`;
        const comp = slotComplianceMap.get(key);
        const effectiveUserId =
          slot.assignedUserId && comp?.allowAssign ? slot.assignedUserId : null;

        const createdSlot = await tx.shiftRoleSlot.create({
          data: {
            tenantId,
            branchId,
            shiftId: createdShift.id,
            operationalRole: slot.operationalRole,
            slotIndex: slot.slotIndex,
            slotStatus: effectiveUserId ? 'Assigned' : 'Open',
            isNurseInCharge: slot.isNurseInCharge,
            isShiftLeader: slot.isShiftLeader,
            requiresNmcPin: slot.requiresNmcPin,
            requiresMedsCompetent: slot.requiresMedsCompetent,
            assignedUserId: effectiveUserId,
            assignedResidentIds: slot.assignedResidentIds,
            complianceSnapshot: comp?.complianceSnapshot ?? undefined,
            overrideReason: comp?.overrideReason ?? null,
            overrideById: comp?.overrideById ?? null,
            flagCompliance: comp?.flagCompliance ?? false,
            createdById: actor.userId,
            updatedById: actor.userId,
          },
        });

        if (effectiveUserId) {
          await tx.shiftAssignment.create({
            data: {
              tenantId,
              branchId,
              shiftId: createdShift.id,
              userId: effectiveUserId,
              slotId: createdSlot.id,
              role: slot.operationalRole,
              operationalRole: slot.operationalRole,
              assignedResidentIds: slot.assignedResidentIds,
              assignedRoomIds: [],
              complianceSnapshot: comp?.complianceSnapshot ?? undefined,
              overrideReason: comp?.overrideReason ?? null,
              overrideById: comp?.overrideById ?? null,
              flagCompliance: comp?.flagCompliance ?? false,
              createdById: actor.userId,
              updatedById: actor.userId,
            },
          });
        }
      }
    }
    return ids;
  });

  return {
    createdShiftIds,
    skippedDuplicatesCount,
    unassignedDueToHardBlock,
  };
}
