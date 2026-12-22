import { prisma } from '@repo/db';
import { isRnOperationalRole, isWorkingShift } from '@repo/rota-engine';

const DAY_MS = 24 * 60 * 60 * 1000;
const CONTINUOUS_SHIFT_MAX_GAP_MS = 30 * 60 * 1000;
export const ROTA_OVERRUN_GRACE_MS = 10 * 60 * 1000;

export interface UnderstaffedShiftAlertItem {
  shiftId: string;
  tenantId: string;
  branchId: string;
  startTime: Date;
  shiftTypeName: string;
  staffCount: number;
  requiredHeadcount: number;
  uniqueResidents: number;
  unfilledMandatorySlots: number;
  missingRnSlots: number;
  reason: string;
}

export interface UnconfirmedDraftShiftItem {
  shiftId: string;
  tenantId: string;
  branchId: string;
  startTime: Date;
  shiftTypeName: string;
  staffIds: string[];
}

export interface OverrunShiftLogItem {
  id: string;
  userId: string;
  user: { id: string; fullName: string } | null;
  shift: {
    id: string;
    tenantId: string;
    branchId: string;
    startTime: Date;
    endTime: Date;
    status: string;
    deletedAt: Date | null;
    createdById: string | null;
    type: { name: string } | null;
  };
}

export interface UpcomingReminderShiftItem {
  id: string;
  tenantId: string;
  branchId: string;
  startTime: Date;
  endTime: Date;
  shiftCategory?: string | null;
  careType?: string | null;
  type: { name: string } | null;
  wing: { name: string } | null;
  tenant: { name: string } | null;
  assignments: Array<{
    user: { id: string; email: string; fullName: string } | null;
  }>;
}

export async function loadUnderstaffedShifts(
  now: Date,
  maxResidentsPerStaff: number,
): Promise<UnderstaffedShiftAlertItem[]> {
  const in24Hours = new Date(now.getTime() + DAY_MS);
  const shifts = await prisma.shift.findMany({
    where: {
      status: 'Published',
      deletedAt: null,
      startTime: { lte: in24Hours },
      endTime: { gte: now },
    },
    include: {
      type: { select: { name: true } },
      assignments: { where: { deletedAt: null } },
      slots: { where: { deletedAt: null } },
    },
  });

  const alerts: UnderstaffedShiftAlertItem[] = [];
  for (const shift of shifts) {
    if (!isWorkingShift(shift.shiftCategory, shift.careType)) continue;

    const activeSlots = shift.slots ?? [];
    const mandatorySlots = activeSlots.filter(
      (s) => !s.isSupernumerary && s.slotStatus !== 'Cancelled',
    );
    const filledSlots = mandatorySlots.filter(
      (s) => s.slotStatus === 'Assigned' || s.slotStatus === 'AgencyBooked',
    );
    const unfilledMandatorySlots = Math.max(
      0,
      mandatorySlots.length - filledSlots.length,
    );
    const missingRnSlots = mandatorySlots.filter(
      (s) =>
        (s.requiresNmcPin ||
          s.isNurseInCharge ||
          isRnOperationalRole(s.operationalRole)) &&
        s.slotStatus !== 'Assigned' &&
        s.slotStatus !== 'AgencyBooked',
    ).length;

    const staffCount =
      mandatorySlots.length > 0 ? filledSlots.length : shift.assignments.length;
    const requiredHeadcount = Math.max(
      shift.requiredHeadcount ?? 1,
      mandatorySlots.length,
    );

    const residentSet = new Set<string>([
      ...(shift.targetResidentIds ?? []),
      ...shift.assignments.flatMap((a) => a.assignedResidentIds ?? []),
      ...activeSlots.flatMap((s) => s.assignedResidentIds ?? []),
    ]);
    const uniqueResidents = residentSet.size;

    const ratioBreach =
      staffCount > 0 &&
      uniqueResidents > 0 &&
      uniqueResidents / staffCount > maxResidentsPerStaff;

    const isUnderstaffed =
      staffCount === 0 ||
      unfilledMandatorySlots > 0 ||
      missingRnSlots > 0 ||
      staffCount < requiredHeadcount ||
      ratioBreach;

    if (!isUnderstaffed) continue;

    const reason =
      missingRnSlots > 0
        ? `${missingRnSlots} unfilled Registered Nurse slot(s)`
        : unfilledMandatorySlots > 0
          ? `${unfilledMandatorySlots} unfilled mandatory slot(s) (${staffCount}/${requiredHeadcount} filled)`
          : staffCount === 0
            ? 'no staff assigned'
            : `${staffCount} staff for ${uniqueResidents} residents — below safe staffing ratio`;

    alerts.push({
      shiftId: shift.id,
      tenantId: shift.tenantId,
      branchId: shift.branchId,
      startTime: shift.startTime,
      shiftTypeName: shift.type?.name || 'Shift',
      staffCount,
      requiredHeadcount,
      uniqueResidents,
      unfilledMandatorySlots,
      missingRnSlots,
      reason,
    });
  }

  return alerts;
}

export async function loadUnconfirmedDraftShifts(
  now: Date,
): Promise<UnconfirmedDraftShiftItem[]> {
  const in24Hours = new Date(now.getTime() + DAY_MS);
  const shifts = await prisma.shift.findMany({
    where: {
      status: 'Draft',
      deletedAt: null,
      startTime: { gte: now, lte: in24Hours },
    },
    include: {
      type: { select: { name: true } },
      assignments: { where: { deletedAt: null }, select: { userId: true } },
    },
  });

  return shifts
    .filter((shift) => isWorkingShift(shift.shiftCategory, shift.careType))
    .map((shift) => ({
      shiftId: shift.id,
      tenantId: shift.tenantId,
      branchId: shift.branchId,
      startTime: shift.startTime,
      shiftTypeName: shift.type?.name || 'Shift',
      staffIds: Array.from(new Set(shift.assignments.map((a) => a.userId))),
    }));
}

async function hasContinuousFollowingPublishedShift(
  tenantId: string,
  userId: string,
  shift: { id: string; startTime: Date; endTime: Date },
): Promise<boolean> {
  const windowUpper = new Date(
    shift.endTime.getTime() + CONTINUOUS_SHIFT_MAX_GAP_MS,
  );
  const candidate = await prisma.shift.findFirst({
    where: {
      tenantId,
      id: { not: shift.id },
      deletedAt: null,
      status: 'Published',
      startTime: { gte: shift.endTime, lte: windowUpper },
      assignments: { some: { userId, deletedAt: null } },
    },
    select: {
      id: true,
      startTime: true,
      endTime: true,
      status: true,
      deletedAt: true,
    },
    orderBy: { startTime: 'asc' },
  });

  if (!candidate) return false;
  if (candidate.deletedAt || candidate.status !== 'Published') return false;
  if (candidate.endTime.getTime() <= candidate.startTime.getTime())
    return false;
  const gapMs = candidate.startTime.getTime() - shift.endTime.getTime();
  return gapMs >= 0 && gapMs <= CONTINUOUS_SHIFT_MAX_GAP_MS;
}

export async function loadOverrunShiftLogs(
  now: Date,
  graceMs: number = ROTA_OVERRUN_GRACE_MS,
): Promise<OverrunShiftLogItem[]> {
  const graceCutoff = new Date(now.getTime() - graceMs);
  const openLogs = await prisma.staffShiftLog.findMany({
    where: {
      status: 'Started',
      actualEndTime: null,
      shift: {
        deletedAt: null,
        status: 'Published',
        endTime: { lte: graceCutoff },
      },
    },
    include: {
      user: { select: { id: true, fullName: true } },
      shift: {
        select: {
          id: true,
          tenantId: true,
          branchId: true,
          startTime: true,
          endTime: true,
          status: true,
          deletedAt: true,
          createdById: true,
          type: { select: { name: true } },
        },
      },
    },
  });

  const results: OverrunShiftLogItem[] = [];
  for (const log of openLogs) {
    if (
      !log.shift ||
      log.shift.endTime.getTime() <= log.shift.startTime.getTime()
    ) {
      continue;
    }
    const hasContinuous = await hasContinuousFollowingPublishedShift(
      log.shift.tenantId,
      log.userId,
      log.shift,
    );
    if (hasContinuous) continue;
    results.push(log as unknown as OverrunShiftLogItem);
  }
  return results;
}

export async function loadUpcomingReminderShifts(
  now: Date,
): Promise<UpcomingReminderShiftItem[]> {
  const windowStart = new Date(now.getTime() - 10 * 60 * 1000);
  const windowEnd = new Date(now.getTime() + 35 * 60 * 1000);

  const shifts = await prisma.shift.findMany({
    where: {
      status: 'Published',
      deletedAt: null,
      startTime: { gte: windowStart, lte: windowEnd },
      assignments: { some: { deletedAt: null } },
    },
    include: {
      type: true,
      wing: true,
      tenant: { select: { name: true } },
      assignments: {
        where: { deletedAt: null },
        include: {
          user: { select: { id: true, email: true, fullName: true } },
        },
      },
    },
  });

  return shifts.filter((shift) =>
    isWorkingShift(shift.shiftCategory, shift.careType),
  ) as unknown as UpcomingReminderShiftItem[];
}
