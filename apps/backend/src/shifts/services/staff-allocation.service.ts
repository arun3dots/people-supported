import { Injectable, Optional } from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  PropertyAllocationSummaryDTO,
  StaffAllocationItemDTO,
  StaffAllocationResponseDTO,
} from '@repo/schema';
import {
  calculateShiftDurationBreakdown,
  getUkWeekBounds,
  isWorkingShift,
} from '@repo/rota-engine';
import { RotaReadFacade } from '../../rota-read/rota-read.facade';

@Injectable()
export class StaffAllocationService {
  constructor(
    @Optional()
    private readonly rotaRead: RotaReadFacade = new RotaReadFacade(),
  ) {}

  /**
   * Computes branch-scoped staff allocation metrics, waking vs sleep-in workload,
   * unified leave availability, and property/wing coverage.
   */
  async getAllocationOverview(
    tenantId: string,
    branchId: string,
    from?: Date,
    to?: Date,
    wingId?: string,
  ): Promise<StaffAllocationResponseDTO> {
    const defaultWeek = getUkWeekBounds(new Date());
    const windowStart = from ?? defaultWeek.start;
    const windowEnd = to ?? defaultWeek.end;

    const [schemesCount, wings, staffUsers, shifts, activeResidents] =
      await Promise.all([
        prisma.scheme.count({
          where: { tenantId, branchId, deletedAt: null },
        }),
        prisma.wing.findMany({
          where: {
            tenantId,
            branchId,
            deletedAt: null,
            ...(wingId ? { id: wingId } : {}),
          },
          select: {
            id: true,
            name: true,
            branchId: true,
            branch: { select: { name: true } },
          },
        }),
        prisma.user.findMany({
          where: {
            tenantId,
            deletedAt: null,
            branches: { some: { branchId } },
          },
          select: {
            id: true,
            tenantId: true,
            fullName: true,
            email: true,
            isActive: true,
            profile: {
              select: {
                contractType: true,
                contractedHoursPerWeek: true,
              },
            },
            role: { select: { name: true } },
            assignedWings: {
              where: { branchId, deletedAt: null },
              select: {
                id: true,
                name: true,
                branchId: true,
                branch: { select: { name: true } },
              },
            },
            assignedResidents: {
              where: { branchId, deletedAt: null, status: 'Active' },
              select: { id: true },
            },
          },
          orderBy: { fullName: 'asc' },
        }),
        prisma.shift.findMany({
          where: {
            tenantId,
            branchId,
            deletedAt: null,
            status: { not: 'Cancelled' },
            startTime: { lte: windowEnd },
            endTime: { gte: windowStart },
            ...(wingId ? { wingId } : {}),
          },
          select: {
            id: true,
            wingId: true,
            wing: { select: { name: true } },
            startTime: true,
            endTime: true,
            careType: true,
            shiftCategory: true,
            breakDurationMinutes: true,
            isBreakPaid: true,
            isSleepIn: true,
            assignments: {
              where: { deletedAt: null },
              select: { userId: true, assignedResidentIds: true },
            },
          },
        }),
        prisma.resident.findMany({
          where: { tenantId, branchId, deletedAt: null, status: 'Active' },
          select: {
            id: true,
            bed: { select: { room: { select: { wingId: true } } } },
          },
        }),
      ]);

    const onLeaveIds = await this.rotaRead.getStaffOnLeaveIds(
      tenantId,
      staffUsers.map((u) => u.id),
      new Date(),
      branchId,
    );

    const shiftsByUserId = new Map<
      string,
      {
        count: number;
        wakingHours: number;
        residentIds: Set<string>;
        propertyNames: Set<string>;
        sharedHours: number;
        oneToOneHours: number;
        twoToOneHours: number;
        sleepInHours: number;
        wakingNightHours: number;
      }
    >();
    const shiftsCountByWingId = new Map<string, number>();
    let unfilledShiftsCount = 0;
    let totalScheduledWakingHours = 0;

    for (const shift of shifts) {
      if (!isWorkingShift(shift.shiftCategory, shift.careType)) continue;

      const isSleepIn =
        shift.isSleepIn ||
        shift.shiftCategory === 'SleepIn' ||
        Boolean(shift.careType?.toLowerCase().includes('sleep'));
      const breakdown = calculateShiftDurationBreakdown({
        startTime: shift.startTime,
        endTime: shift.endTime,
        breakDurationMinutes: shift.breakDurationMinutes,
        isBreakPaid: shift.isBreakPaid,
        isSleepIn,
      });

      if (shift.wingId) {
        shiftsCountByWingId.set(
          shift.wingId,
          (shiftsCountByWingId.get(shift.wingId) ?? 0) + 1,
        );
      }
      if (shift.assignments.length === 0) {
        unfilledShiftsCount += 1;
        continue;
      }

      // Separate sleep-in flat nights from waking scheduled hours
      if (!isSleepIn) {
        totalScheduledWakingHours +=
          breakdown.wakingHours * shift.assignments.length;
      }

      for (const assignment of shift.assignments) {
        const entry = shiftsByUserId.get(assignment.userId) ?? {
          count: 0,
          wakingHours: 0,
          residentIds: new Set<string>(),
          propertyNames: new Set<string>(),
          sharedHours: 0,
          oneToOneHours: 0,
          twoToOneHours: 0,
          sleepInHours: 0,
          wakingNightHours: 0,
        };
        if (shift.wing?.name) entry.propertyNames.add(shift.wing.name);

        entry.count += 1;
        if (isSleepIn) {
          entry.sleepInHours += breakdown.grossHours;
        } else {
          entry.wakingHours += breakdown.wakingHours;
          const cat = shift.shiftCategory;
          const careLower = (shift.careType ?? '').toLowerCase();
          if (cat === 'TwoToOne' || careLower.includes('2:1')) {
            entry.twoToOneHours += breakdown.wakingHours;
          } else if (cat === 'OneToOne' || careLower.includes('1:1')) {
            entry.oneToOneHours += breakdown.wakingHours;
          } else if (
            cat === 'WakingNight' ||
            careLower.includes('waking') ||
            careLower.includes('night')
          ) {
            entry.wakingNightHours += breakdown.wakingHours;
          } else {
            entry.sharedHours += breakdown.wakingHours;
          }
        }

        for (const rId of assignment.assignedResidentIds) {
          entry.residentIds.add(rId);
        }
        shiftsByUserId.set(assignment.userId, entry);
      }
    }

    const round1 = (v: number): number => Math.round(v * 10) / 10;

    const staffItems: StaffAllocationItemDTO[] = staffUsers.map((user) => {
      const workload = shiftsByUserId.get(user.id);
      const scheduledHours = round1(workload?.wakingHours ?? 0);
      const contracted = user.profile?.contractedHoursPerWeek ?? 37.5;
      const contractType = user.profile?.contractType ?? null;
      const utilizationPercent =
        contracted > 0 ? Math.round((scheduledHours / contracted) * 100) : 0;
      const isOnLeave = onLeaveIds.has(user.id);
      const roleName = user.role?.name ?? 'Staff';
      const isNight = roleName.toLowerCase().includes('night');
      const hasLocation = user.assignedWings.length > 0;
      const assignmentType = isNight
        ? 'Night Cover'
        : contractType || (hasLocation ? 'Assigned' : 'Unassigned');

      let availability: StaffAllocationItemDTO['availability'] = 'Available';
      if (!user.isActive) availability = 'Inactive';
      else if (isOnLeave) availability = 'On Leave';
      else if (utilizationPercent >= 100) availability = 'Fully Booked';

      const uniqueResidentIds = new Set<string>([
        ...user.assignedResidents.map((r) => r.id),
        ...(workload ? Array.from(workload.residentIds) : []),
      ]);
      const uniquePropertyNames = Array.from(
        new Set<string>([
          ...user.assignedWings.map((w) => w.name),
          ...(workload ? Array.from(workload.propertyNames) : []),
        ]),
      );

      return {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        roleName,
        contractType,
        contractedHoursPerWeek: contracted,
        isActive: user.isActive,
        isOnLeave,
        assignedWings: user.assignedWings.map((w) => ({
          id: w.id,
          name: w.name,
          branchId: w.branchId,
          branchName: w.branch?.name ?? null,
        })),
        allocatedPropertyNames: uniquePropertyNames,
        assignedResidentsCount: uniqueResidentIds.size,
        scheduledShiftsCount: workload?.count ?? 0,
        scheduledHours,
        utilizationPercent,
        careMix: {
          sharedHours: round1(workload?.sharedHours ?? 0),
          oneToOneHours: round1(workload?.oneToOneHours ?? 0),
          twoToOneHours: round1(workload?.twoToOneHours ?? 0),
          sleepInHours: round1(workload?.sleepInHours ?? 0),
          wakingNightHours: round1(workload?.wakingNightHours ?? 0),
        },
        assignmentType,
        availability,
      };
    });

    const staffCountByWingId = new Map<string, number>();
    for (const user of staffUsers) {
      for (const w of user.assignedWings) {
        staffCountByWingId.set(w.id, (staffCountByWingId.get(w.id) ?? 0) + 1);
      }
    }

    const residentsCountByWingId = new Map<string, number>();
    for (const res of activeResidents) {
      const wId = res.bed?.room?.wingId;
      if (wId) {
        residentsCountByWingId.set(
          wId,
          (residentsCountByWingId.get(wId) ?? 0) + 1,
        );
      }
    }

    const propertySummaries: PropertyAllocationSummaryDTO[] = wings.map((w) => {
      const assignedStaffCount = staffCountByWingId.get(w.id) ?? 0;
      const scheduledShiftsCount = shiftsCountByWingId.get(w.id) ?? 0;
      return {
        id: w.id,
        name: w.name,
        branchId: w.branchId,
        branchName: w.branch?.name ?? null,
        assignedStaffCount,
        scheduledShiftsCount,
        activeResidentsCount: residentsCountByWingId.get(w.id) ?? 0,
        isCovered: assignedStaffCount > 0 || scheduledShiftsCount > 0,
      };
    });

    return {
      summary: {
        totalStaff: staffItems.length,
        assignedStaffCount: staffItems.filter(
          (s) => s.assignedWings.length > 0 || s.scheduledShiftsCount > 0,
        ).length,
        onLeaveCount: staffItems.filter((s) => s.isOnLeave).length,
        availableStaffCount: staffItems.filter(
          (s) => s.isActive && !s.isOnLeave,
        ).length,
        activeSchemes: schemesCount,
        totalProperties: propertySummaries.length,
        coveredProperties: propertySummaries.filter((p) => p.isCovered).length,
        unfilledShiftsCount,
        totalScheduledHours: round1(totalScheduledWakingHours),
      },
      staff: staffItems,
      properties: propertySummaries,
    };
  }
}
