import { isRnOperationalRole } from "./setting-defaults";
import type {
  RoleRequirementBlueprint,
  SafeStaffingSlotInput,
} from "./safe-staffing.types";

export function isFilledFloorSlot(slot: SafeStaffingSlotInput): boolean {
  if (slot.isSupernumerary) return false;
  return slot.slotStatus === "Assigned" || slot.slotStatus === "AgencyBooked";
}

export function matchesRoleRequirement(
  slot: SafeStaffingSlotInput,
  req: RoleRequirementBlueprint,
): boolean {
  if (req.isNurseInCharge && !slot.isNurseInCharge) return false;
  if (req.isShiftLeader && !slot.isShiftLeader) return false;
  if (
    req.requiresNmcPin &&
    !(slot.requiresNmcPin || isRnOperationalRole(slot.operationalRole))
  ) {
    return false;
  }
  if (req.requiresMedsCompetent && !slot.requiresMedsCompetent) return false;
  if (
    req.operationalRole &&
    req.operationalRole !== "*" &&
    slot.operationalRole.toLowerCase() !== req.operationalRole.toLowerCase()
  ) {
    if (
      isRnOperationalRole(req.operationalRole) &&
      !req.isNurseInCharge &&
      isRnOperationalRole(slot.operationalRole)
    ) {
      return true;
    }
    return false;
  }
  return true;
}

function requirementSpecificity(req: RoleRequirementBlueprint): number {
  let score = 0;
  if (req.isNurseInCharge) score += 16;
  if (req.isShiftLeader) score += 8;
  if (req.requiresMedsCompetent) score += 4;
  if (req.requiresNmcPin) score += 2;
  if (req.operationalRole && req.operationalRole !== "*") score += 1;
  return score;
}

export function allocateExclusiveRoleCounts(
  filledSlots: readonly SafeStaffingSlotInput[],
  requirements: readonly RoleRequirementBlueprint[],
): number[] {
  const counts = requirements.map(() => 0);
  if (requirements.length === 0 || filledSlots.length === 0) return counts;

  const units: Array<{ reqIdx: number; req: RoleRequirementBlueprint }> = [];
  const orderedIndices = requirements
    .map((_, idx) => idx)
    .sort(
      (a, b) =>
        requirementSpecificity(requirements[b]!) -
        requirementSpecificity(requirements[a]!),
    );
  for (const reqIdx of orderedIndices) {
    const req = requirements[reqIdx]!;
    for (let k = 0; k < req.minCount; k++) {
      units.push({ reqIdx, req });
    }
  }

  const slotOwner = new Array<number>(filledSlots.length).fill(-1);
  const tryMatch = (unitIdx: number, visited: boolean[]): boolean => {
    const { req } = units[unitIdx]!;
    for (let sIdx = 0; sIdx < filledSlots.length; sIdx++) {
      if (visited[sIdx] || !matchesRoleRequirement(filledSlots[sIdx]!, req)) {
        continue;
      }
      visited[sIdx] = true;
      if (slotOwner[sIdx] === -1 || tryMatch(slotOwner[sIdx]!, visited)) {
        slotOwner[sIdx] = unitIdx;
        return true;
      }
    }
    return false;
  };

  for (let uIdx = 0; uIdx < units.length; uIdx++) {
    const visited = new Array<boolean>(filledSlots.length).fill(false);
    if (tryMatch(uIdx, visited)) {
      counts[units[uIdx]!.reqIdx]!++;
    }
  }
  return counts;
}

export function evaluateWindowMinimumCoverage(
  winStart: Date,
  winEnd: Date,
  matchingShifts: ReadonlyArray<{
    startTime: Date;
    endTime: Date;
    slots: readonly SafeStaffingSlotInput[];
  }>,
  requirements: readonly RoleRequirementBlueprint[],
): { minFilledStaff: number; minRnFilled: number; minRoleCounts: number[] } {
  const winStartMs = winStart.getTime();
  const winEndMs = winEnd.getTime();
  const points = new Set<number>([winStartMs, winEndMs]);
  for (const s of matchingShifts) {
    points.add(Math.max(winStartMs, Math.min(winEndMs, s.startTime.getTime())));
    points.add(Math.max(winStartMs, Math.min(winEndMs, s.endTime.getTime())));
  }
  const sorted = Array.from(points).sort((a, b) => a - b);

  let minFilledStaff = Number.POSITIVE_INFINITY;
  let minRnFilled = Number.POSITIVE_INFINITY;
  const minRoleCounts = requirements.map(() => Number.POSITIVE_INFINITY);

  for (let i = 0; i < sorted.length - 1; i++) {
    const segStart = sorted[i]!;
    const segEnd = sorted[i + 1]!;
    if (segEnd <= segStart) continue;

    const activeSlots = matchingShifts
      .filter(
        (s) => s.startTime.getTime() <= segStart && s.endTime.getTime() >= segEnd,
      )
      .flatMap((s) => s.slots.filter(isFilledFloorSlot));

    const rnCount = activeSlots.filter(
      (sl) => sl.requiresNmcPin || isRnOperationalRole(sl.operationalRole),
    ).length;
    const roleCounts = allocateExclusiveRoleCounts(activeSlots, requirements);

    if (activeSlots.length < minFilledStaff) minFilledStaff = activeSlots.length;
    if (rnCount < minRnFilled) minRnFilled = rnCount;
    for (let r = 0; r < requirements.length; r++) {
      if (roleCounts[r]! < minRoleCounts[r]!) minRoleCounts[r] = roleCounts[r]!;
    }
  }

  return {
    minFilledStaff: Number.isFinite(minFilledStaff) ? minFilledStaff : 0,
    minRnFilled: Number.isFinite(minRnFilled) ? minRnFilled : 0,
    minRoleCounts: minRoleCounts.map((c) => (Number.isFinite(c) ? c : 0)),
  };
}
