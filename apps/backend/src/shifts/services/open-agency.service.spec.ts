import { BadRequestException, ConflictException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type { AuditService } from '../../audit/audit.service';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import type { NotificationsService } from '../../notifications/notifications.service';
import type { RotaComplianceService } from './rota-compliance.service';
import type { RotaPeriodService } from './rota-period.service';
import { OpenShiftService } from './open-shift.service';
import { AgencyBookingService } from './agency-booking.service';

jest.mock('@repo/db', () => ({
  prisma: {
    shiftRoleSlot: {
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    openShiftOffer: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      count: jest.fn(),
    },
    shiftAssignment: { updateMany: jest.fn(), create: jest.fn() },
    agencyBooking: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    user: { findMany: jest.fn() },
    $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) =>
      Promise.resolve(cb(prisma)),
    ),
  },
}));

describe('OpenShiftService & AgencyBookingService (Module 1)', () => {
  const triggerAlertMock = jest.fn().mockResolvedValue(undefined);
  const mockAudit = {
    emit: jest.fn().mockResolvedValue(undefined),
  } as unknown as AuditService;
  const mockNotify = {
    triggerAlert: triggerAlertMock,
  } as unknown as NotificationsService;
  const mockPeriod = {
    assertPeriodNotLocked: jest.fn().mockResolvedValue(undefined),
  } as unknown as RotaPeriodService;
  const mockCompliance = {
    evaluateCandidate: jest.fn(),
    enforceCompliance: jest.fn(),
  } as unknown as RotaComplianceService;

  const openShiftService = new OpenShiftService(
    mockCompliance,
    mockPeriod,
    mockAudit,
    mockNotify,
  );
  const agencyService = new AgencyBookingService(mockPeriod, mockAudit);

  const managerActor: AuthenticatedUser = {
    userId: 'mgr-1',
    email: 'mgr@care.uk',
    roleName: 'Manager',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('broadcasts open shift ONLY to eligible staff who pass compliance pre-filtering', async () => {
    (prisma.shiftRoleSlot.findFirst as jest.Mock).mockResolvedValue({
      id: 'slot-1',
      shiftId: 'shift-1',
      branchId: 'branch-1',
      slotStatus: 'Open',
      operationalRole: 'CareAssistant',
      requiresNmcPin: false,
      requiresMedsCompetent: false,
      assignedResidentIds: [],
      shift: {
        startTime: new Date('2026-06-20T07:00:00Z'),
        endTime: new Date('2026-06-20T15:00:00Z'),
        shiftCategory: 'ResidentialFloor',
        careType: null,
        targetResidentIds: [],
        deletedAt: null,
        wing: { name: 'Oak Wing' },
      },
    });
    (prisma.openShiftOffer.create as jest.Mock).mockResolvedValue({
      id: 'offer-1',
      channel: 'InternalPool',
      status: 'Open',
    });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([
      { id: 'worker-ok' },
      { id: 'worker-blocked' },
    ]);
    (mockCompliance.evaluateCandidate as jest.Mock)
      .mockResolvedValueOnce({
        hardBlocks: [],
        overridesRequired: [],
        advisories: [],
        findings: [],
        allowed: true,
        requiresOverrideReason: false,
      })
      .mockResolvedValueOnce({
        hardBlocks: [
          {
            code: 'APPROVED_LEAVE_CLASH',
            level: 'HardBlock',
            message: 'On leave',
          },
        ],
        overridesRequired: [],
        advisories: [],
        findings: [],
        allowed: false,
        requiresOverrideReason: false,
      });

    const result = await openShiftService.createOffer(
      'tenant-1',
      'branch-1',
      { slotId: 'slot-1', channel: 'InternalPool' },
      'mgr-1',
    );

    expect(result.eligibleNotifiedCount).toBe(1);
    expect(triggerAlertMock).toHaveBeenCalledTimes(1);
    expect(triggerAlertMock).toHaveBeenCalledWith(
      expect.objectContaining({ recipientId: 'worker-ok' }),
    );
  });

  it('throws ConflictException when two workers claim the same open shift concurrently', async () => {
    (prisma.openShiftOffer.findFirst as jest.Mock).mockResolvedValue({
      id: 'offer-1',
      branchId: 'branch-1',
      shiftId: 'shift-1',
      slotId: 'slot-1',
      channel: 'InternalPool',
      status: 'Open',
      expiresAt: null,
      slot: {
        operationalRole: 'CareAssistant',
        requiresNmcPin: false,
        requiresMedsCompetent: false,
        assignedResidentIds: [],
      },
      shift: {
        startTime: new Date('2026-06-20T07:00:00Z'),
        endTime: new Date('2026-06-20T15:00:00Z'),
        shiftCategory: 'ResidentialFloor',
        careType: null,
        targetResidentIds: [],
      },
    });
    (mockCompliance.evaluateCandidate as jest.Mock).mockResolvedValue({
      hardBlocks: [],
      overridesRequired: [],
      advisories: [],
      findings: [],
      allowed: true,
      requiresOverrideReason: false,
    });
    (prisma.openShiftOffer.updateMany as jest.Mock).mockResolvedValue({
      count: 0,
    });

    await expect(
      openShiftService.claimOffer('offer-1', 'tenant-1', 'worker-2', {}),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects agency booking on an RN slot when workerNmcPin is missing, and allows cancel + rebook on same slotId', async () => {
    const rnSlot = {
      id: 'slot-rn',
      shiftId: 'shift-rn',
      branchId: 'branch-1',
      slotStatus: 'Open',
      operationalRole: 'RegisteredNurse',
      requiresNmcPin: true,
      shift: {
        startTime: new Date('2026-06-20T07:00:00Z'),
        endTime: new Date('2026-06-20T19:00:00Z'),
        deletedAt: null,
      },
    };
    (prisma.shiftRoleSlot.findFirst as jest.Mock).mockResolvedValue(rnSlot);

    // 1. Missing NMC PIN -> BadRequestException
    await expect(
      agencyService.createBooking(
        'slot-rn',
        'tenant-1',
        {
          agencyName: 'MedLocum',
          workerName: 'Sam RN',
          operationalRole: 'RegisteredNurse',
          dbsVerified: true,
          rtwVerified: true,
          status: 'Confirmed',
          hourlyRate: 42,
        },
        'mgr-1',
      ),
    ).rejects.toThrow(BadRequestException);

    // 2. Valid NMC PIN -> creates active booking and marks slot AgencyBooked
    (prisma.agencyBooking.findFirst as jest.Mock).mockResolvedValueOnce(null);
    (prisma.agencyBooking.create as jest.Mock).mockResolvedValueOnce({
      id: 'ag-1',
      slotId: 'slot-rn',
      status: 'Confirmed',
      nmcPin: '12A3456E',
    });

    const first = await agencyService.createBooking(
      'slot-rn',
      'tenant-1',
      {
        agencyName: 'MedLocum',
        workerName: 'Sam RN',
        operationalRole: 'RegisteredNurse',
        nmcPin: '12A3456E',
        dbsVerified: true,
        rtwVerified: true,
        status: 'Confirmed',
        hourlyRate: 42,
      },
      'mgr-1',
    );
    expect(first.id).toBe('ag-1');

    // 3. Cancel first booking -> sets status Cancelled and reverts slot to Open
    (prisma.agencyBooking.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'ag-1',
      slotId: 'slot-rn',
      branchId: 'branch-1',
      status: 'Confirmed',
      shift: rnSlot.shift,
    });
    (prisma.agencyBooking.update as jest.Mock).mockResolvedValueOnce({
      id: 'ag-1',
      status: 'Cancelled',
    });

    const cancelled = await agencyService.cancelBooking(
      'ag-1',
      'tenant-1',
      { reason: 'Worker fell ill', reopenSlot: true },
      managerActor.userId,
    );
    expect(cancelled.status).toBe('Cancelled');
    expect(prisma.shiftRoleSlot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'slot-rn' },
        data: expect.objectContaining({
          slotStatus: 'Open',
          agencyBookingId: null,
        }),
      }),
    );

    // 4. Rebook same slotId -> succeeds (active booking query filters status !== 'Cancelled')
    (prisma.agencyBooking.findFirst as jest.Mock).mockResolvedValueOnce(null);
    (prisma.agencyBooking.create as jest.Mock).mockResolvedValueOnce({
      id: 'ag-2',
      slotId: 'slot-rn',
      status: 'Confirmed',
      nmcPin: '21C9876E',
    });

    const rebooked = await agencyService.createBooking(
      'slot-rn',
      'tenant-1',
      {
        agencyName: 'NurseDirect',
        workerName: 'Pat RN',
        operationalRole: 'RegisteredNurse',
        nmcPin: '21C9876E',
        dbsVerified: true,
        rtwVerified: true,
        status: 'Confirmed',
        hourlyRate: 44,
      },
      'mgr-1',
    );
    expect(rebooked.id).toBe('ag-2');
  });
});
