import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { prisma } from '@repo/db';
import { EMPTY_ROLE_PERMISSIONS } from '@repo/schema';
import type { AuditService } from '../../audit/audit.service';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import type { NotificationsService } from '../../notifications/notifications.service';
import { LeaveRequestService } from './leave-request.service';
import { StaffAvailabilityService } from './staff-availability.service';

jest.mock('@repo/db', () => ({
  prisma: {
    user: { findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn() },
    leaveRequest: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    shiftAssignment: {
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    shiftRoleSlot: { update: jest.fn() },
    staffAvailability: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) =>
      Promise.resolve(cb(prisma)),
    ),
  },
}));

describe('Module 2: LeaveRequest & StaffAvailability', () => {
  const triggerAlertMock = jest.fn().mockResolvedValue(undefined);
  const triggerMatrixAlertMock = jest.fn().mockResolvedValue(undefined);
  const mockAudit = {
    emit: jest.fn().mockResolvedValue(undefined),
  } as unknown as AuditService;
  const mockNotify = {
    triggerAlert: triggerAlertMock,
    triggerMatrixAlert: triggerMatrixAlertMock,
  } as unknown as NotificationsService;

  const leaveService = new LeaveRequestService(mockAudit, mockNotify);
  const availService = new StaffAvailabilityService(mockAudit);

  const carerActor: AuthenticatedUser = {
    userId: 'carer-1',
    email: 'c1@care.uk',
    fullName: 'Carer One',
    roleName: 'Carer',
  };
  const managerActor: AuthenticatedUser = {
    userId: 'mgr-1',
    email: 'mgr@care.uk',
    fullName: 'Manager One',
    roleName: 'Manager',
    permissions: {
      ...EMPTY_ROLE_PERMISSIONS,
      rota: {
        read: true,
        write: true,
        delete: true,
        publish: true,
        overrideCompliance: true,
        manageAgency: true,
        manageRequests: true,
        managePolicy: true,
      },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('auto-unassigns conflicting shifts & emits ROT-004 staffing gap alert on leave approval', async () => {
    (prisma.leaveRequest.findFirst as jest.Mock).mockResolvedValue({
      id: 'lv-1',
      tenantId: 'tenant-1',
      branchId: 'branch-1',
      staffId: 'carer-1',
      type: 'Annual Leave',
      status: 'Pending',
      startDate: new Date('2026-06-22T00:00:00Z'),
      endDate: new Date('2026-06-23T00:00:00Z'),
      isPartialDay: false,
      startTime: null,
      endTime: null,
      staff: { id: 'carer-1', fullName: 'Carer One', email: 'c1@care.uk' },
    });
    (prisma.leaveRequest.update as jest.Mock).mockResolvedValue({
      id: 'lv-1',
      status: 'Approved',
    });
    (prisma.shiftAssignment.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'asgn-conflict',
        shiftId: 'shift-conflict',
        slotId: 'slot-conflict',
        slot: { id: 'slot-conflict', operationalRole: 'CareAssistant' },
        shift: {
          id: 'shift-conflict',
          branchId: 'branch-1',
          status: 'Published',
          startTime: new Date('2026-06-22T07:00:00Z'),
          endTime: new Date('2026-06-22T15:00:00Z'),
        },
      },
    ]);
    (prisma.user.findMany as jest.Mock).mockResolvedValue([{ id: 'mgr-1' }]);

    const res = await leaveService.updateStatus(
      'tenant-1',
      'lv-1',
      managerActor,
      { status: 'Approved' },
    );

    expect(res.reopenedSlots).toHaveLength(1);
    expect(prisma.shiftAssignment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'asgn-conflict' },
        data: expect.objectContaining({ deletedById: 'mgr-1' }),
      }),
    );
    expect(prisma.shiftRoleSlot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'slot-conflict' },
        data: expect.objectContaining({
          slotStatus: 'Open',
          assignedUserId: null,
        }),
      }),
    );
    expect(triggerMatrixAlertMock).toHaveBeenCalledWith(
      'ROT-004',
      expect.objectContaining({ tenantId: 'tenant-1', branchId: 'branch-1' }),
    );
  });

  it('rejects invalid leave range (endDate < startDate), blocks peer cancel, and bulk-upserts availability', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({
      id: 'carer-1',
      fullName: 'Carer One',
      branches: [{ branchId: 'branch-1' }],
    });
    await expect(
      leaveService.create('tenant-1', carerActor, {
        type: 'Annual Leave',
        startDate: '2026-06-25',
        endDate: '2026-06-22',
      }),
    ).rejects.toThrow(BadRequestException);

    (prisma.leaveRequest.findFirst as jest.Mock).mockResolvedValue({
      id: 'lv-2',
      staffId: 'carer-other',
      status: 'Pending',
    });
    await expect(
      leaveService.updateStatus('tenant-1', 'lv-2', carerActor, {
        status: 'Cancelled',
      }),
    ).rejects.toThrow(ForbiddenException);

    (prisma.staffAvailability.create as jest.Mock).mockResolvedValue({
      id: 'av-1',
    });
    const bulkRes = await availService.bulkUpsert(
      'tenant-1',
      'branch-1',
      carerActor,
      {
        entries: [
          { kind: 'RecurringWeekly', dayOfWeek: 1, preference: 'Preferred' },
          { kind: 'RecurringWeekly', dayOfWeek: 2, preference: 'Unavailable' },
        ],
      },
    );
    expect(bulkRes).toHaveLength(2);
    expect(prisma.staffAvailability.updateMany).toHaveBeenCalled();
  });
});
