import { prisma } from '@repo/db';
import { isWorkingShift } from '@repo/rota-engine';
import {
  findStaffOnLeaveInRange,
  getUkDayWindowForInstant,
  isWorkingRow,
} from './rota-read-scope.helper';

export interface PropertyCoverageShift {
  id: string;
  wingId: string | null;
  startTime: Date;
  endTime: Date;
  requiredHeadcount: number;
  assignments: Array<{
    userId: string;
    user: { id: string; fullName: string };
  }>;
}

export interface PropertyCoverageForDay {
  shiftsByWingId: Map<string, PropertyCoverageShift[]>;
  offStaffIds: Set<string>;
}

export interface CsvReportShiftRow {
  id: string;
  startTime: Date;
  endTime: Date;
  shiftWindow: string | null;
  durationHours: number | null;
  careType: string | null;
  shiftCategory: string;
  status: string;
  notes: string | null;
  wing: { name: string } | null;
  assignments: Array<{ user: { fullName: string } | null }>;
  slots: Array<{
    operationalRole: string;
    slotStatus: string;
    assignedUser: { fullName: string } | null;
  }>;
  agencyBookings: Array<{
    agencyName: string;
    workerName: string;
    operationalRole: string;
    status: string;
  }>;
}

export {
  loadStaffRotaSarExport,
  type StaffRotaSarExport,
} from './rota-read-sar.helper';

export async function loadActiveOnShiftUserIds(
  tenantId: string,
  params: {
    at?: Date;
    residentId?: string;
    branchId?: string;
    roleNames?: string[];
    fallbackToBranchStaff?: boolean;
  } = {},
): Promise<string[]> {
  const at = params.at ?? new Date();
  let targetBranchId = params.branchId;
  let residentRoomId: string | null = null;
  let residentWingId: string | null = null;

  if (params.residentId) {
    const resident = await prisma.resident.findFirst({
      where: { id: params.residentId, tenantId, deletedAt: null },
      select: {
        branchId: true,
        bed: { select: { roomId: true, room: { select: { wingId: true } } } },
      },
    });
    if (resident) {
      targetBranchId = resident.branchId ?? targetBranchId;
      residentRoomId = resident.bed?.roomId ?? null;
      residentWingId = resident.bed?.room?.wingId ?? null;
    }
  }

  const scopeOr: Array<Record<string, unknown>> = [];
  if (params.residentId) {
    scopeOr.push({ assignedResidentIds: { has: params.residentId } });
    if (residentRoomId) {
      scopeOr.push({ assignedRoomIds: { has: residentRoomId } });
    }
    if (residentWingId) {
      scopeOr.push({
        assignedResidentIds: { isEmpty: true },
        assignedRoomIds: { isEmpty: true },
        shift: { wingId: residentWingId },
      });
    }
  }

  const activeAssignments = await prisma.shiftAssignment.findMany({
    where: {
      deletedAt: null,
      shift: {
        tenantId,
        ...(targetBranchId ? { branchId: targetBranchId } : {}),
        status: 'Published',
        deletedAt: null,
        startTime: { lte: at },
        endTime: { gte: at },
      },
      ...(scopeOr.length > 0 ? { OR: scopeOr } : {}),
      user: {
        isActive: true,
        deletedAt: null,
        ...(params.roleNames?.length
          ? { role: { name: { in: params.roleNames } } }
          : {}),
      },
    },
    select: {
      userId: true,
      shift: { select: { shiftCategory: true, careType: true } },
    },
  });

  const matched = Array.from(
    new Set(
      activeAssignments
        .filter((a) => !a.shift || isWorkingRow(a.shift))
        .map((a) => a.userId),
    ),
  );
  if (matched.length > 0 || params.fallbackToBranchStaff === false) {
    return matched;
  }

  // Branch-scoped fallback ONLY — prevents cross-branch NEWS2 broadcast leaks.
  const fallbackUsers = await prisma.user.findMany({
    where: {
      tenantId,
      isActive: true,
      deletedAt: null,
      ...(params.roleNames?.length
        ? { role: { name: { in: params.roleNames } } }
        : {}),
      ...(targetBranchId
        ? {
            OR: [
              { branches: { some: { branchId: targetBranchId } } },
              { branches: { none: {} } },
            ],
          }
        : {}),
    },
    select: { id: true },
  });
  return fallbackUsers.map((u) => u.id);
}

export async function loadPropertyCoverageForDay(
  branchId: string,
  date: Date = new Date(),
  wingIds?: string[],
): Promise<PropertyCoverageForDay> {
  const { start, end } = getUkDayWindowForInstant(date);

  const shifts = await prisma.shift.findMany({
    where: {
      branchId,
      deletedAt: null,
      status: { not: 'Cancelled' },
      startTime: { lte: end },
      endTime: { gte: start },
      ...(wingIds && wingIds.length > 0 ? { wingId: { in: wingIds } } : {}),
    },
    select: {
      id: true,
      tenantId: true,
      wingId: true,
      startTime: true,
      endTime: true,
      shiftCategory: true,
      careType: true,
      requiredHeadcount: true,
      assignments: {
        where: { deletedAt: null },
        select: {
          userId: true,
          user: { select: { id: true, fullName: true } },
        },
      },
    },
  });

  const offStaffIds = new Set<string>();
  const shiftsByWingId = new Map<string, PropertyCoverageShift[]>();
  const tenantIds = new Set<string>();

  for (const shift of shifts) {
    tenantIds.add(shift.tenantId);
    if (!isWorkingShift(shift.shiftCategory, shift.careType)) {
      for (const a of shift.assignments) offStaffIds.add(a.userId);
      continue;
    }
    if (!shift.wingId) continue;
    const list = shiftsByWingId.get(shift.wingId) ?? [];
    list.push({
      id: shift.id,
      wingId: shift.wingId,
      startTime: shift.startTime,
      endTime: shift.endTime,
      requiredHeadcount: shift.requiredHeadcount,
      assignments: shift.assignments,
    });
    shiftsByWingId.set(shift.wingId, list);
  }

  if (tenantIds.size > 0) {
    const leaveIds = await findStaffOnLeaveInRange({
      tenantIds: Array.from(tenantIds),
      branchId,
      rangeStart: start,
      rangeEnd: end,
    });
    for (const uid of leaveIds) offStaffIds.add(uid);
  }

  return { shiftsByWingId, offStaffIds };
}

export async function loadShiftsForCsvReport(
  tenantId: string,
  branchId?: string,
  limit = 500,
): Promise<CsvReportShiftRow[]> {
  return prisma.shift.findMany({
    where: { tenantId, deletedAt: null, ...(branchId ? { branchId } : {}) },
    select: {
      id: true,
      startTime: true,
      endTime: true,
      shiftWindow: true,
      durationHours: true,
      careType: true,
      shiftCategory: true,
      status: true,
      notes: true,
      wing: { select: { name: true } },
      assignments: {
        where: { deletedAt: null },
        select: { user: { select: { fullName: true } } },
      },
      slots: {
        where: { deletedAt: null },
        select: {
          operationalRole: true,
          slotStatus: true,
          assignedUser: { select: { fullName: true } },
        },
      },
      agencyBookings: {
        where: { deletedAt: null, status: { not: 'Cancelled' } },
        select: {
          agencyName: true,
          workerName: true,
          operationalRole: true,
          status: true,
        },
      },
    },
    orderBy: { startTime: 'desc' },
    take: limit,
  });
}
