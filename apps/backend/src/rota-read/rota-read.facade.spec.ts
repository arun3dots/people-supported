import { prisma } from '@repo/db';
import { RotaReadFacade } from './rota-read.facade';

jest.mock('@repo/db', () => ({
  prisma: {
    shiftAssignment: { findMany: jest.fn() },
    resident: { findMany: jest.fn(), findFirst: jest.fn(), count: jest.fn() },
    shift: { findMany: jest.fn(), findFirst: jest.fn() },
    leaveRequest: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
    staffShiftLog: { findMany: jest.fn() },
    shiftSwapRequest: { findMany: jest.fn() },
    shiftRequest: { findMany: jest.fn() },
    staffAvailability: { findMany: jest.fn() },
    shiftRoleSlot: { findMany: jest.fn() },
    shiftHandover: { findMany: jest.fn() },
  },
}));

describe('RotaReadFacade', () => {
  const facade = new RotaReadFacade();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('resolves assigned residents from direct, room, and wing scopes while excluding OffRestDay', async () => {
    (prisma.shiftAssignment.findMany as jest.Mock).mockResolvedValue([
      {
        shiftId: 'shift-1',
        assignedResidentIds: ['res-direct'],
        assignedRoomIds: ['room-1'],
        shift: {
          id: 'shift-1',
          wingId: 'wing-ignored-for-specific-1to1',
          careType: null,
          shiftCategory: 'OneToOne',
          startTime: new Date('2026-06-10T07:00:00Z'),
          endTime: new Date('2026-06-10T19:00:00Z'),
        },
      },
      {
        shiftId: 'shift-wing-floor',
        assignedResidentIds: [],
        assignedRoomIds: [],
        shift: {
          id: 'shift-wing-floor',
          wingId: 'wing-1',
          careType: null,
          shiftCategory: 'ResidentialFloor',
          startTime: new Date('2026-06-10T07:00:00Z'),
          endTime: new Date('2026-06-10T19:00:00Z'),
        },
      },
      {
        shiftId: 'shift-off',
        assignedResidentIds: ['res-off'],
        assignedRoomIds: [],
        shift: {
          id: 'shift-off',
          wingId: 'wing-off',
          careType: 'Off',
          shiftCategory: 'OffRestDay',
          startTime: new Date('2026-06-10T07:00:00Z'),
          endTime: new Date('2026-06-10T19:00:00Z'),
        },
      },
    ]);
    (prisma.resident.findMany as jest.Mock).mockResolvedValue([
      { id: 'res-room' },
      { id: 'res-wing' },
    ]);

    const ids = await facade.getAssignedResidentIdsForUserInWindow(
      'tenant-1',
      'carer-1',
      new Date('2026-06-10T07:00:00Z'),
      new Date('2026-06-10T19:00:00Z'),
    );

    expect(ids.sort()).toEqual(['res-direct', 'res-room', 'res-wing']);
    expect(prisma.shiftAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'carer-1',
          deletedAt: null,
          shift: expect.objectContaining({
            tenantId: 'tenant-1',
            status: 'Published',
            deletedAt: null,
          }),
        }),
      }),
    );
    expect(prisma.resident.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          deletedAt: null,
          OR: expect.arrayContaining([
            { bed: { roomId: { in: ['room-1'] } } },
            { bed: { room: { wingId: { in: ['wing-1'] } } } },
          ]),
        }),
      }),
    );
  });

  it('uses inclusive UK calendar day bounds (BST) for getStaffOnLeaveIds on unified LeaveRequest', async () => {
    (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([
      {
        staffId: 'staff-a',
        startDate: new Date('2026-07-15T00:00:00.000Z'),
        endDate: new Date('2026-07-15T00:00:00.000Z'),
        isPartialDay: false,
        startTime: null,
        endTime: null,
      },
      {
        staffId: 'staff-b',
        startDate: new Date('2026-07-14T00:00:00.000Z'),
        endDate: new Date('2026-07-16T00:00:00.000Z'),
        isPartialDay: false,
        startTime: null,
        endTime: null,
      },
    ]);

    // 2026-07-14T23:30:00Z is 2026-07-15 00:30 BST in Europe/London -> inclusive match!
    const onLeave = await facade.getStaffOnLeaveIds(
      'tenant-1',
      ['staff-a', 'staff-b', 'staff-c'],
      new Date('2026-07-14T23:30:00.000Z'),
      'branch-1',
    );

    expect(Array.from(onLeave).sort()).toEqual(['staff-a', 'staff-b']);
    const queryArg = (prisma.leaveRequest.findMany as jest.Mock).mock
      .calls[0][0];
    expect(queryArg.where.status).toBe('Approved');
    expect(queryArg.where.deletedAt).toBeNull();
  });

  it('resolves on-shift users by resident wing and falls back ONLY to branch-scoped staff', async () => {
    (prisma.resident.findFirst as jest.Mock).mockResolvedValue({
      branchId: 'branch-1',
      bed: { roomId: 'room-1', room: { wingId: 'wing-1' } },
    });
    (prisma.shiftAssignment.findMany as jest.Mock).mockResolvedValueOnce([
      {
        userId: 'nurse-1',
        shift: { shiftCategory: 'NursingFloor', careType: null },
      },
    ]);

    const onShift = await facade.getActiveOnShiftUserIds('tenant-1', {
      branchId: 'branch-1',
      residentId: 'res-1',
      at: new Date('2026-06-10T10:00:00Z'),
    });
    expect(onShift).toEqual(['nurse-1']);
    expect(prisma.user.findMany).not.toHaveBeenCalled();

    // Nobody on shift -> branch-scoped fallback only (never cross-branch)
    (prisma.shiftAssignment.findMany as jest.Mock).mockResolvedValueOnce([]);
    (prisma.user.findMany as jest.Mock).mockResolvedValueOnce([
      { id: 'branch-nurse-1' },
    ]);

    const fallback = await facade.getActiveOnShiftUserIds('tenant-1', {
      branchId: 'branch-1',
      residentId: 'res-1',
      roleNames: ['Nurse', 'Carer'],
      fallbackToBranchStaff: true,
      at: new Date('2026-06-10T10:00:00Z'),
    });
    expect(fallback).toEqual(['branch-nurse-1']);
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          OR: expect.arrayContaining([
            { branches: { some: { branchId: 'branch-1' } } },
          ]),
        }),
      }),
    );
  });

  it('returns monitoring inputs for jobs (understaffed, unconfirmed drafts, overruns, reminders)', async () => {
    (prisma.shift.findMany as jest.Mock)
      // 1. understaffedShifts
      .mockResolvedValueOnce([
        {
          id: 'shift-day',
          tenantId: 'tenant-1',
          branchId: 'branch-1',
          wingId: 'wing-1',
          startTime: new Date('2026-06-10T09:00:00Z'),
          endTime: new Date('2026-06-10T17:00:00Z'),
          shiftCategory: 'NursingFloor',
          careType: null,
          requiredHeadcount: 3,
          wing: { name: 'Maple Wing' },
          assignments: [{ id: 'a1' }],
          slots: [
            { slotStatus: 'Assigned', isSupernumerary: false },
            { slotStatus: 'Open', isSupernumerary: false },
          ],
        },
      ])
      // 2. unconfirmedDraftShifts
      .mockResolvedValueOnce([
        {
          id: 'shift-draft',
          tenantId: 'tenant-1',
          branchId: 'branch-1',
          startTime: new Date('2026-06-11T07:00:00Z'),
          endTime: new Date('2026-06-11T15:00:00Z'),
          shiftCategory: 'ResidentialFloor',
          careType: null,
          wing: { name: 'Oak Wing' },
          type: { name: 'Early' },
          assignments: [{ userId: 'carer-1' }],
        },
      ])
      // 3. upcomingReminderShifts
      .mockResolvedValueOnce([]);
    (prisma.resident.count as jest.Mock).mockResolvedValue(10);
    (prisma.shift.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.staffShiftLog.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'log-overrun',
        shiftId: 'shift-old',
        userId: 'carer-1',
        tenantId: 'tenant-1',
        actualStartTime: new Date('2026-06-09T19:00:00Z'),
        shift: {
          id: 'shift-old',
          branchId: 'branch-1',
          startTime: new Date('2026-06-09T19:00:00Z'),
          endTime: new Date('2026-06-10T07:00:00Z'),
          type: { name: 'Night' },
        },
        user: { id: 'carer-1', fullName: 'Bob Carer' },
      },
    ]);

    const res = await facade.getMonitoringInputsForJobs(
      new Date('2026-06-10T08:00:00Z'),
    );

    expect(res.understaffedShifts).toHaveLength(1);
    expect(res.unconfirmedDraftShifts).toHaveLength(1);
    expect(res.overrunShiftLogs).toHaveLength(1);
    expect(res.overrunShiftLogs[0].id).toBe('log-overrun');
  });

  it('exports full GDPR Staff SAR records and builds CSV shift rows with slot/agency details', async () => {
    (prisma.shiftAssignment.findMany as jest.Mock).mockResolvedValue([
      { id: 'a1' },
    ]);
    (prisma.shiftRoleSlot.findMany as jest.Mock).mockResolvedValue([
      { id: 's1' },
    ]);
    (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([
      { id: 'lv1' },
    ]);
    (prisma.shiftSwapRequest.findMany as jest.Mock).mockResolvedValue([
      { id: 'sw1' },
    ]);
    (prisma.shiftRequest.findMany as jest.Mock).mockResolvedValue([
      { id: 'sr1' },
    ]);
    (prisma.staffAvailability.findMany as jest.Mock).mockResolvedValue([
      { id: 'av1' },
    ]);
    (prisma.staffShiftLog.findMany as jest.Mock).mockResolvedValue([
      { id: 'l1' },
    ]);
    (prisma.shiftHandover.findMany as jest.Mock).mockResolvedValue([
      { id: 'h1' },
    ]);

    const sar = await facade.getStaffRotaSarExport('tenant-1', 'staff-1');
    expect(sar.leaveRequests).toHaveLength(1);
    expect(sar.shiftSwapRequests).toHaveLength(1);
    expect(sar.staffAvailabilities).toHaveLength(1);
    expect(sar.shiftRoleSlots).toHaveLength(1);
    expect(sar.shiftHandovers).toHaveLength(1);
    expect(sar.staffShiftLogs).toHaveLength(1);

    (prisma.shift.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'sh-1',
        startTime: new Date('2026-06-10T07:00:00Z'),
        endTime: new Date('2026-06-10T15:00:00Z'),
        shiftWindow: 'Day',
        durationHours: 8,
        status: 'Published',
        shiftCategory: 'NursingFloor',
        careType: null,
        notes: 'Handover complete',
        wing: { name: 'Maple Wing' },
        assignments: [{ user: { fullName: 'Alice RN' } }],
        slots: [
          {
            slotStatus: 'Assigned',
            operationalRole: 'RegisteredNurse',
            assignedUser: { fullName: 'Alice RN' },
          },
          {
            slotStatus: 'AgencyBooked',
            operationalRole: 'HealthcareAssistant',
            assignedUser: null,
          },
        ],
        agencyBookings: [
          {
            agencyName: 'MedStaff UK',
            workerName: 'Tom Agency',
            operationalRole: 'HealthcareAssistant',
            status: 'Confirmed',
          },
        ],
      },
    ]);

    const rows = await facade.getShiftsForCsvReport(
      'tenant-1',
      'branch-1',
      100,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].shiftCategory).toBe('NursingFloor');
    expect(rows[0].slots).toHaveLength(2);
    expect(rows[0].agencyBookings[0].agencyName).toBe('MedStaff UK');
  });
});
