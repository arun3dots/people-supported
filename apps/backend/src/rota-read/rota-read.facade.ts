import { Injectable } from '@nestjs/common';
import { prisma } from '@repo/db';
import {
  ActiveAssignmentScope,
  extractScopeFromAssignments,
  findStaffOnLeaveInRange,
  getUkDayWindowForInstant,
  isWorkingRow,
  loadActiveAssignmentScopeForUser,
  resolveResidentIdsFromScope,
  ShiftScopeRow,
} from './rota-read-scope.helper';
import {
  loadOverrunShiftLogs,
  loadUnconfirmedDraftShifts,
  loadUnderstaffedShifts,
  loadUpcomingReminderShifts,
  OverrunShiftLogItem,
  ROTA_OVERRUN_GRACE_MS,
  UnconfirmedDraftShiftItem,
  UnderstaffedShiftAlertItem,
  UpcomingReminderShiftItem,
} from './rota-read-monitoring.helper';
import {
  CsvReportShiftRow,
  loadActiveOnShiftUserIds,
  loadPropertyCoverageForDay,
  loadShiftsForCsvReport,
  loadStaffRotaSarExport,
  PropertyCoverageForDay,
  StaffRotaSarExport,
} from './rota-read-reports.helper';

export type {
  ActiveAssignmentScope,
  CsvReportShiftRow,
  OverrunShiftLogItem,
  PropertyCoverageForDay,
  StaffRotaSarExport,
  UnconfirmedDraftShiftItem,
  UnderstaffedShiftAlertItem,
  UpcomingReminderShiftItem,
};

export interface DailyStaffingSummary {
  staffOnLeaveCount: number;
  staffOnDutyCount: number;
  onLeaveUserIds: string[];
}

export interface RotaMonitoringInputs {
  understaffedShifts: UnderstaffedShiftAlertItem[];
  unconfirmedDraftShifts: UnconfirmedDraftShiftItem[];
  overrunShiftLogs: OverrunShiftLogItem[];
  upcomingReminderShifts: UpcomingReminderShiftItem[];
}

/**
 * Zero-cycle read-only facade over Rota & Leave persistence.
 * External modules must query shift/leave state through this facade.
 */
@Injectable()
export class RotaReadFacade {
  async getAssignedResidentIdsForUserInWindow(
    tenantId: string,
    userId: string,
    from: Date,
    to: Date,
  ): Promise<string[]> {
    if (!tenantId || !userId) return [];

    const rows = await prisma.shiftAssignment.findMany({
      where: {
        userId,
        deletedAt: null,
        shift: {
          tenantId,
          deletedAt: null,
          status: 'Published',
          startTime: { lte: to },
          endTime: { gte: from },
        },
      },
      select: {
        shiftId: true,
        assignedResidentIds: true,
        assignedRoomIds: true,
        shift: {
          select: {
            id: true,
            wingId: true,
            shiftCategory: true,
            careType: true,
            startTime: true,
            endTime: true,
          },
        },
      },
    });

    const scope = extractScopeFromAssignments(
      rows as unknown as ShiftScopeRow[],
    );
    return resolveResidentIdsFromScope(
      tenantId,
      scope.residentIds,
      scope.roomIds,
      scope.wingIds,
    );
  }

  getActiveAssignmentScopeForUser(
    tenantId: string,
    userId: string | undefined,
    date: Date = new Date(),
    options?: { shiftId?: string; includeAllDayAssignments?: boolean },
  ): Promise<ActiveAssignmentScope> {
    return loadActiveAssignmentScopeForUser(tenantId, userId, date, options);
  }

  async getDailyStaffingSummary(
    tenantId: string,
    date: Date = new Date(),
    branchId?: string,
  ): Promise<DailyStaffingSummary> {
    const { start, end } = getUkDayWindowForInstant(date);
    const onLeaveSet = await findStaffOnLeaveInRange({
      tenantIds: [tenantId],
      branchId,
      rangeStart: start,
      rangeEnd: end,
    });
    const onLeaveUserIds = Array.from(onLeaveSet);

    const assignments = await prisma.shiftAssignment.findMany({
      where: {
        deletedAt: null,
        shift: {
          tenantId,
          ...(branchId ? { branchId } : {}),
          status: 'Published',
          deletedAt: null,
          startTime: { lte: end },
          endTime: { gte: start },
        },
        user: {
          isActive: true,
          deletedAt: null,
          ...(onLeaveUserIds.length > 0
            ? { id: { notIn: onLeaveUserIds } }
            : {}),
        },
      },
      select: {
        userId: true,
        shift: { select: { shiftCategory: true, careType: true } },
      },
    });

    const activeDutyUsers = new Set<string>();
    for (const row of assignments) {
      if (isWorkingRow(row.shift)) activeDutyUsers.add(row.userId);
    }

    return {
      staffOnLeaveCount: onLeaveUserIds.length,
      staffOnDutyCount: activeDutyUsers.size,
      onLeaveUserIds,
    };
  }

  async getStaffOnLeaveIds(
    tenantIdOrIds: string | string[],
    userIds: string[],
    dateOrNow: Date = new Date(),
    branchId?: string,
  ): Promise<Set<string>> {
    const tenantIds = Array.isArray(tenantIdOrIds)
      ? Array.from(new Set(tenantIdOrIds.filter(Boolean)))
      : tenantIdOrIds
        ? [tenantIdOrIds]
        : [];
    if (tenantIds.length === 0 || userIds.length === 0) return new Set();

    return findStaffOnLeaveInRange({
      tenantIds,
      userIds,
      branchId,
      rangeStart: dateOrNow,
      rangeEnd: new Date(dateOrNow.getTime() + 1),
    });
  }

  getActiveOnShiftUserIds(
    tenantId: string,
    params?: {
      at?: Date;
      residentId?: string;
      branchId?: string;
      roleNames?: string[];
      fallbackToBranchStaff?: boolean;
    },
  ): Promise<string[]> {
    return loadActiveOnShiftUserIds(tenantId, params);
  }

  getPropertyCoverageForDay(
    branchId: string,
    date: Date = new Date(),
    wingIds?: string[],
  ): Promise<PropertyCoverageForDay> {
    return loadPropertyCoverageForDay(branchId, date, wingIds);
  }

  async getMonitoringInputsForJobs(
    now: Date = new Date(),
  ): Promise<RotaMonitoringInputs> {
    const maxRatio = Number(process.env.SAFE_STAFFING_RATIO || 6);
    const [
      understaffedShifts,
      unconfirmedDraftShifts,
      overrunShiftLogs,
      upcomingReminderShifts,
    ] = await Promise.all([
      loadUnderstaffedShifts(now, maxRatio),
      loadUnconfirmedDraftShifts(now),
      loadOverrunShiftLogs(now, ROTA_OVERRUN_GRACE_MS),
      loadUpcomingReminderShifts(now),
    ]);
    return {
      understaffedShifts,
      unconfirmedDraftShifts,
      overrunShiftLogs,
      upcomingReminderShifts,
    };
  }

  async getRotaComplianceMonitoring(now: Date = new Date()): Promise<{
    understaffedShifts: UnderstaffedShiftAlertItem[];
    unconfirmedDraftShifts: UnconfirmedDraftShiftItem[];
  }> {
    const maxRatio = Number(process.env.SAFE_STAFFING_RATIO || 6);
    const [understaffedShifts, unconfirmedDraftShifts] = await Promise.all([
      loadUnderstaffedShifts(now, maxRatio),
      loadUnconfirmedDraftShifts(now),
    ]);
    return { understaffedShifts, unconfirmedDraftShifts };
  }

  getOverrunShiftLogs(now: Date = new Date()): Promise<OverrunShiftLogItem[]> {
    return loadOverrunShiftLogs(now, ROTA_OVERRUN_GRACE_MS);
  }

  getUpcomingReminderShifts(
    now: Date = new Date(),
  ): Promise<UpcomingReminderShiftItem[]> {
    return loadUpcomingReminderShifts(now);
  }

  getShiftsForCsvReport(
    tenantId: string,
    branchId?: string,
    limit = 500,
  ): Promise<CsvReportShiftRow[]> {
    return loadShiftsForCsvReport(tenantId, branchId, limit);
  }

  getStaffRotaSarExport(
    tenantId: string,
    staffUserId: string,
  ): Promise<StaffRotaSarExport> {
    return loadStaffRotaSarExport(tenantId, staffUserId);
  }
}
