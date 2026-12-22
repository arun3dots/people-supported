import { PassThrough } from 'stream';
import type { Response } from 'express';
import { Reflector } from '@nestjs/core';
import { prisma } from '@repo/db';
import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator';
import type { AuditService } from '../../audit/audit.service';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { ShiftAttendanceService } from './shift-attendance.service';
import { StaffAllocationService } from './staff-allocation.service';
import { ShiftCrudService } from './shift-crud.service';
import { streamShiftDetailPdf } from './shift-pdf.util';
import { RotaPolicyController } from '../rota-policy.controller';
import { SafeStaffingController } from '../safe-staffing.controller';
import { RotaPeriodController } from '../rota-period.controller';
import { RotaPatternController } from '../rota-pattern.controller';
import { ShiftSlotController } from '../shift-slot.controller';
import { OpenAgencyController } from '../open-agency.controller';
import { ShiftAttendanceController } from '../shift-attendance.controller';
import { SlReconciliationController } from '../sl-reconciliation.controller';
import { ShiftsController } from '../shifts.controller';
import type { RotaComplianceService } from './rota-compliance.service';
import type { RotaPeriodService } from './rota-period.service';

jest.mock('@repo/db', () => ({
  prisma: {
    shift: { findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    shiftRoleSlot: {
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    shiftAssignment: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    openShiftOffer: { updateMany: jest.fn() },
    staffShiftLog: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    user: { findMany: jest.fn() },
    resident: { findMany: jest.fn() },
    scheme: { count: jest.fn() },
    wing: { findMany: jest.fn() },
    leaveRequest: { findMany: jest.fn() },
    $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) =>
      Promise.resolve(cb(prisma)),
    ),
  },
}));

describe('Rota CRUD regressions, Attendance, StaffAllocation, Multi-handover PDF & RBAC metadata', () => {
  const auditEmitMock = jest.fn().mockResolvedValue(undefined);
  const mockAudit = { emit: auditEmitMock } as unknown as AuditService;
  const mockCompliance = {
    enforceCompliance: jest.fn(),
  } as unknown as RotaComplianceService;
  const mockPeriod = {
    assertPeriodNotLocked: jest.fn().mockResolvedValue(undefined),
  } as unknown as RotaPeriodService;

  const attendanceService = new ShiftAttendanceService(mockAudit);
  const allocationService = new StaffAllocationService();
  const crudService = new ShiftCrudService(
    mockCompliance,
    mockPeriod,
    mockAudit,
  );
  const actor: AuthenticatedUser = {
    userId: 'mgr-1',
    email: 'm@c.uk',
    roleName: 'Manager',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const baseShift = {
    tenantId: 'tenant-1',
    branchId: 'branch-1',
    typeId: 'type-orig' as string | null,
    wingId: 'wing-orig',
    schemeId: null,
    unitId: null,
    roomId: null,
    startTime: new Date('2026-06-20T07:00:00Z'),
    endTime: new Date('2026-06-20T15:00:00Z'),
    status: 'Draft',
    shiftCategory: 'ResidentialFloor',
    careType: null,
    targetResidentIds: [],
    requiredHeadcount: 1,
    breakDurationMinutes: 30,
    isBreakPaid: false,
    isSleepIn: false,
    notes: 'old',
    slots: [],
    assignments: [],
  };

  it('PATCH preserves typeId, attendance adjusts with audit, allocation separates sleep-in, and PDF renders multi-handovers', async () => {
    (prisma.shift.findFirst as jest.Mock).mockResolvedValue({
      ...baseShift,
      id: 'sh-1',
    });
    (prisma.shift.update as jest.Mock).mockResolvedValue({
      id: 'sh-1',
      typeId: 'type-orig',
      notes: 'updated',
    });

    await crudService.update('sh-1', { notes: 'updated' }, 'tenant-1', actor);
    const updateData = (prisma.shift.update as jest.Mock).mock.calls[0][0].data;
    expect(updateData.typeId).toBeUndefined();
    expect(updateData.notes).toBe('updated');

    (prisma.staffShiftLog.findFirst as jest.Mock).mockResolvedValue({
      id: 'log-1',
      actualStartTime: new Date('2026-06-20T07:05:00Z'),
      actualEndTime: new Date('2026-06-20T15:00:00Z'),
      adjustedStartTime: null,
      adjustedEndTime: null,
      shift: { id: 'sh-1' },
    });
    (prisma.staffShiftLog.update as jest.Mock).mockResolvedValue({
      id: 'log-1',
      attendanceStatus: 'Approved',
      user: { fullName: 'Alice Worker' },
    });
    await attendanceService.adjustAttendanceLog(
      'log-1',
      {
        attendanceStatus: 'Approved',
        adjustmentReason: 'Forgot to clock in on time',
        adjustedBreakMinutes: 30,
      },
      'tenant-1',
      'mgr-1',
    );
    expect(auditEmitMock).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: 'ATTENDANCE_ADJUSTED' }),
    );

    (prisma.scheme.count as jest.Mock).mockResolvedValue(1);
    (prisma.wing.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.user.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'u1',
        tenantId: 'tenant-1',
        fullName: 'Alice Worker',
        email: 'a@c.uk',
        isActive: true,
        profile: { contractType: 'Full-Time', contractedHoursPerWeek: 37.5 },
        role: { name: 'Carer' },
        assignedWings: [],
        assignedResidents: [],
      },
    ]);
    (prisma.shift.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'sh-sleep',
        wingId: null,
        wing: null,
        startTime: new Date('2026-06-20T22:00:00Z'),
        endTime: new Date('2026-06-21T07:00:00Z'),
        careType: null,
        shiftCategory: 'SleepIn',
        breakDurationMinutes: 0,
        isBreakPaid: true,
        isSleepIn: true,
        assignments: [{ userId: 'u1', assignedResidentIds: [] }],
      },
    ]);
    (prisma.resident.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([]);

    const alloc = await allocationService.getAllocationOverview(
      'tenant-1',
      'branch-1',
    );
    expect(alloc.staff[0].scheduledHours).toBe(0);
    expect(alloc.staff[0].careMix.sleepInHours).toBe(9);

    const chunks: Buffer[] = [];
    const stream = new PassThrough();
    const headers: Record<string, string> = {};
    const mockRes = Object.assign(stream, {
      setHeader: (k: string, v: string) => {
        headers[k] = v;
        return mockRes;
      },
    }) as unknown as Response;

    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', reject);
      streamShiftDetailPdf(
        mockRes,
        {
          id: 'sh-1',
          startTime: new Date('2026-06-20T07:00:00Z'),
          endTime: new Date('2026-06-20T15:00:00Z'),
          status: 'Published',
          handovers: [
            {
              authorName: 'Nurse A',
              handoverType: 'Clinical',
              comment: 'Note 1',
              missedTasks: 0,
              createdAt: new Date(),
            },
            {
              authorName: 'Carer B',
              handoverType: 'General',
              comment: 'Note 2',
              missedTasks: 1,
              createdAt: new Date(),
            },
          ],
        },
        'Manager Test',
      );
    });
    expect(headers['Content-Type']).toBe('application/pdf');
    expect(pdfBuffer.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('declares explicit rota.* @Permissions metadata across all manager rota controllers', () => {
    const reflector = new Reflector();
    const checks: Array<[object, string, string]> = [
      [RotaPolicyController.prototype, 'updatePolicy', 'rota.managePolicy'],
      [SafeStaffingController.prototype, 'createRule', 'rota.managePolicy'],
      [RotaPeriodController.prototype, 'publishPeriod', 'rota.publish'],
      [RotaPeriodController.prototype, 'lockPeriod', 'rota.publish'],
      [RotaPeriodController.prototype, 'unlockPeriod', 'rota.publish'],
      [RotaPatternController.prototype, 'applyPattern', 'rota.write'],
      [ShiftSlotController.prototype, 'assignSlot', 'rota.write'],
      [
        OpenAgencyController.prototype,
        'createAgencyBooking',
        'rota.manageAgency',
      ],
      [ShiftAttendanceController.prototype, 'adjustAttendance', 'rota.write'],
      [
        SlReconciliationController.prototype,
        'exportReconciliation',
        'rota.read',
      ],
      [ShiftsController.prototype, 'create', 'rota.write'],
      [ShiftsController.prototype, 'delete', 'rota.delete'],
    ];

    for (const [proto, method, expectedPerm] of checks) {
      const handler = (proto as Record<string, unknown>)[method];
      const perms = reflector.get<string[]>(
        PERMISSIONS_KEY,
        handler as () => void,
      );
      expect(perms).toContain(expectedPerm);
    }
  });

  it('PATCH with existing slots preserves AgencyBooked slotStatus and agencyBookingId in-place', async () => {
    (prisma.shift.findFirst as jest.Mock).mockResolvedValue({
      ...baseShift,
      id: 'sh-agency',
      typeId: null,
      wingId: 'wing-1',
      endTime: new Date('2026-06-20T19:00:00Z'),
      status: 'Published',
      shiftCategory: 'NursingFloor',
      notes: 'Original',
      slots: [
        {
          id: 'slot-agency-1',
          slotStatus: 'AgencyBooked',
          agencyBookingId: 'ab-1',
          assignedUserId: null,
          operationalRole: 'NurseInCharge',
          requiresNmcPin: true,
          requiresMedsCompetent: true,
        },
      ],
    });
    (prisma.shiftRoleSlot.update as jest.Mock).mockResolvedValue({
      id: 'slot-agency-1',
    });
    (prisma.shift.update as jest.Mock).mockResolvedValue({
      id: 'sh-agency',
      notes: 'Updated notes',
    });

    await crudService.update(
      'sh-agency',
      {
        notes: 'Updated notes',
        shiftCategory: 'NursingFloor',
        slots: [
          {
            id: 'slot-agency-1',
            operationalRole: 'NurseInCharge',
            slotIndex: 0,
            slotStatus: 'AgencyBooked',
            isNurseInCharge: true,
            isShiftLeader: true,
            isSupernumerary: false,
            requiresNmcPin: true,
            requiresMedsCompetent: true,
            assignedUserId: null,
            assignedResidentIds: [],
            assignedRoomIds: [],
          },
        ],
      },
      'tenant-1',
      actor,
    );

    expect(prisma.shiftRoleSlot.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          shiftId: 'sh-agency',
          id: { notIn: ['slot-agency-1'] },
        }) as unknown,
      }),
    );
    expect(prisma.shiftRoleSlot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'slot-agency-1' },
        data: expect.objectContaining({
          slotStatus: 'AgencyBooked',
          agencyBookingId: 'ab-1',
          assignedUserId: null,
        }) as unknown,
      }),
    );
    expect(prisma.shiftRoleSlot.create).not.toHaveBeenCalled();
  });
});
