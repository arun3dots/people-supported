import { NotFoundException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  CandidateResidentConstraintInput,
  CandidateStaffInput,
  ExistingShiftWindowInput,
  StaffAvailabilityInput,
  StaffCertificationInput,
  StaffLeaveInput,
  StaffTrainingInput,
} from '@repo/rota-engine';

const WTR_LOOKBACK_DAYS = 17 * 7 + 14;
const LOOKAHEAD_DAYS = 21;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface HydratedCandidateStaff {
  staff: CandidateStaffInput;
  healthClearance: { status: string; notes: string | null } | null;
}

export async function hydrateCandidateStaffWithHealth(
  tenantId: string,
  userId: string,
  anchorDate: Date,
): Promise<HydratedCandidateStaff> {
  const lookbackStart = new Date(
    anchorDate.getTime() - WTR_LOOKBACK_DAYS * DAY_MS,
  );
  const lookaheadEnd = new Date(anchorDate.getTime() + LOOKAHEAD_DAYS * DAY_MS);

  const [user, assignments, leaves, availabilities] = await Promise.all([
    prisma.user.findFirst({
      where: { id: userId, tenantId, deletedAt: null },
      select: {
        id: true,
        fullName: true,
        isActive: true,
        profile: {
          select: {
            nmcPin: true,
            nmcPinExpiry: true,
            wtrOptOut: true,
            contractedHoursPerWeek: true,
          },
        },
        rightToWork: {
          select: {
            rtwStatus: true,
            expiryDate: true,
            maxHoursPerWeek: true,
          },
        },
        dbsCheck: {
          select: {
            status: true,
            expiryDate: true,
          },
        },
        certifications: {
          select: {
            name: true,
            skills: true,
            status: true,
            expiryDate: true,
          },
        },
        staffTrainings: {
          select: {
            type: true,
            expiryDate: true,
          },
        },
        healthClearance: {
          select: {
            status: true,
            notes: true,
          },
        },
      },
    }),
    prisma.shiftAssignment.findMany({
      where: {
        userId,
        deletedAt: null,
        shift: {
          tenantId,
          deletedAt: null,
          status: { not: 'Cancelled' },
          startTime: { lte: lookaheadEnd },
          endTime: { gte: lookbackStart },
        },
      },
      select: {
        shiftId: true,
        shift: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            shiftCategory: true,
            careType: true,
            status: true,
            breakDurationMinutes: true,
            isBreakPaid: true,
            isSleepIn: true,
          },
        },
      },
    }),
    prisma.leaveRequest.findMany({
      where: {
        tenantId,
        staffId: userId,
        status: 'Approved',
        deletedAt: null,
        startDate: { lte: lookaheadEnd },
        endDate: { gte: lookbackStart },
      },
      select: {
        id: true,
        status: true,
        startDate: true,
        endDate: true,
        isPartialDay: true,
        startTime: true,
        endTime: true,
      },
    }),
    prisma.staffAvailability.findMany({
      where: {
        tenantId,
        userId,
        deletedAt: null,
      },
      select: {
        kind: true,
        dayOfWeek: true,
        specificDate: true,
        startTime: true,
        endTime: true,
        preference: true,
      },
    }),
  ]);

  if (!user) {
    throw new NotFoundException('Staff member not found for this tenant');
  }

  const existingShifts: ExistingShiftWindowInput[] = assignments.map((a) => ({
    shiftId: a.shift.id,
    startTime: a.shift.startTime,
    endTime: a.shift.endTime,
    shiftCategory: a.shift.shiftCategory,
    careType: a.shift.careType,
    status: a.shift.status,
    breakDurationMinutes: a.shift.breakDurationMinutes,
    isBreakPaid: a.shift.isBreakPaid,
    isSleepIn: a.shift.isSleepIn,
  }));

  const staffLeaves: StaffLeaveInput[] = leaves.map((l) => ({
    id: l.id,
    status: l.status,
    startDate: l.startDate,
    endDate: l.endDate,
    isPartialDay: l.isPartialDay,
    startTime: l.startTime,
    endTime: l.endTime,
  }));

  const staffAvailabilities: StaffAvailabilityInput[] = availabilities.map(
    (av) => ({
      kind: av.kind === 'DateOverride' ? 'DateOverride' : 'RecurringWeekly',
      dayOfWeek: av.dayOfWeek,
      specificDate: av.specificDate,
      startTime: av.startTime,
      endTime: av.endTime,
      preference:
        av.preference === 'Unavailable'
          ? 'Unavailable'
          : av.preference === 'Preferred'
            ? 'Preferred'
            : 'Available',
    }),
  );

  const certifications: StaffCertificationInput[] = (
    user.certifications ?? []
  ).map((c) => ({
    name: c.name,
    skills: c.skills ?? [],
    status: c.status,
    expiryDate: c.expiryDate,
  }));

  const trainings: StaffTrainingInput[] = (user.staffTrainings ?? []).map(
    (t) => ({
      type: t.type,
      expiryDate: t.expiryDate,
    }),
  );

  return {
    staff: {
      userId: user.id,
      fullName: user.fullName,
      nmcPin: user.profile?.nmcPin ?? null,
      nmcPinExpiry: user.profile?.nmcPinExpiry ?? null,
      wtrOptOut: user.profile?.wtrOptOut ?? false,
      contractedHoursPerWeek: user.profile?.contractedHoursPerWeek ?? null,
      rightToWork: user.rightToWork
        ? {
            rtwStatus: user.rightToWork.rtwStatus,
            expiryDate: user.rightToWork.expiryDate,
            maxHoursPerWeek: user.rightToWork.maxHoursPerWeek,
          }
        : null,
      dbsCheck: user.dbsCheck
        ? {
            status: user.dbsCheck.status,
            expiryDate: user.dbsCheck.expiryDate,
          }
        : null,
      certifications,
      trainings,
      leaves: staffLeaves,
      availabilities: staffAvailabilities,
      existingShifts,
    },
    healthClearance: user.healthClearance
      ? {
          status: user.healthClearance.status,
          notes: user.healthClearance.notes ?? null,
        }
      : null,
  };
}

export async function hydrateCandidateStaff(
  tenantId: string,
  userId: string,
  anchorDate: Date,
): Promise<CandidateStaffInput> {
  const { staff } = await hydrateCandidateStaffWithHealth(
    tenantId,
    userId,
    anchorDate,
  );
  return staff;
}

export async function hydrateCandidateResidents(
  tenantId: string,
  residentIds: readonly string[],
): Promise<CandidateResidentConstraintInput[]> {
  const uniqueIds = Array.from(new Set(residentIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const residents = await prisma.resident.findMany({
    where: { id: { in: uniqueIds }, tenantId, deletedAt: null },
    select: {
      id: true,
      fullName: true,
      doNotAssignIds: true,
      preferredCarerIds: true,
      requiredCertifications: true,
    },
  });

  return residents.map((r) => ({
    id: r.id,
    fullName: r.fullName,
    doNotAssignIds: r.doNotAssignIds ?? [],
    preferredCarerIds: r.preferredCarerIds ?? [],
    requiredCertifications: r.requiredCertifications ?? [],
  }));
}
