import { prisma } from '@repo/db';
import { EMPTY_ROLE_PERMISSIONS } from '@repo/schema';
import type { AuditService } from '../../audit/audit.service';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import type { NotificationsService } from '../../notifications/notifications.service';
import type { RotaComplianceService } from './rota-compliance.service';
import type { RotaPeriodService } from './rota-period.service';
import { LeaveRequestService } from './leave-request.service';
import { ShiftSwapService } from './shift-swap.service';
import { ShiftRequestsService } from '../shift-requests.service';

jest.mock('@repo/db', () => ({
  prisma: {
    user: { findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn() },
    leaveRequest: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    shiftAssignment: {
      count: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    shiftRoleSlot: { findFirst: jest.fn(), update: jest.fn() },
    shiftSwapRequest: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    shiftRequest: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) =>
      Promise.resolve(cb(prisma)),
    ),
  },
}));

describe('Module 2: ShiftSwap & /shift-requests compatibility adapter', () => {
  const enforceComplianceMock = jest.fn();
  const mockAudit = {
    emit: jest.fn().mockResolvedValue(undefined),
  } as unknown as AuditService;
  const mockNotify = {
    triggerAlert: jest.fn().mockResolvedValue(undefined),
    triggerMatrixAlert: jest.fn().mockResolvedValue(undefined),
  } as unknown as NotificationsService;
  const mockPeriod = {
    assertPeriodNotLocked: jest.fn().mockResolvedValue(undefined),
  } as unknown as RotaPeriodService;
  const mockCompliance = {
    evaluateCandidate: jest.fn(),
    enforceCompliance: enforceComplianceMock,
  } as unknown as RotaComplianceService;

  const leaveService = new LeaveRequestService(mockAudit, mockNotify);
  const swapService = new ShiftSwapService(
    mockCompliance,
    mockPeriod,
    mockAudit,
    mockNotify,
  );
  const compatService = new ShiftRequestsService(
    mockAudit,
    mockNotify,
    undefined,
    leaveService,
    swapService,
  );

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

  it('executes full peer swap workflow with double compliance check and atomic slot swap', async () => {
    const reqSlot = {
      id: 'slot-a',
      shiftId: 'shift-a',
      branchId: 'branch-1',
      operationalRole: 'CareAssistant',
      assignedUserId: 'carer-1',
      assignedResidentIds: [],
      assignedRoomIds: [],
      requiresNmcPin: false,
      requiresMedsCompetent: false,
      shift: {
        id: 'shift-a',
        startTime: new Date('2026-06-24T07:00:00Z'),
        endTime: new Date('2026-06-24T15:00:00Z'),
        shiftCategory: 'ResidentialFloor',
        careType: null,
      },
    };
    const tgtSlot = {
      ...reqSlot,
      id: 'slot-b',
      shiftId: 'shift-b',
      assignedUserId: 'carer-2',
      shift: {
        ...reqSlot.shift,
        id: 'shift-b',
        startTime: new Date('2026-06-25T07:00:00Z'),
        endTime: new Date('2026-06-25T15:00:00Z'),
      },
    };

    (prisma.shiftSwapRequest.findFirst as jest.Mock).mockResolvedValue({
      id: 'swap-1',
      tenantId: 'tenant-1',
      branchId: 'branch-1',
      requestType: 'Swap',
      status: 'PendingManager',
      requesterUserId: 'carer-1',
      targetUserId: 'carer-2',
      requesterSlot: reqSlot,
      targetSlot: tgtSlot,
    });
    enforceComplianceMock.mockResolvedValue({
      complianceSnapshot: { allowed: true },
      overrideReason: null,
      overrideById: null,
      flagCompliance: false,
    });
    (prisma.shiftSwapRequest.updateMany as jest.Mock).mockResolvedValue({
      count: 1,
    });
    (prisma.shiftSwapRequest.findUnique as jest.Mock).mockResolvedValue({
      id: 'swap-1',
      status: 'Approved',
    });

    const approved = await swapService.reviewByManager(
      'swap-1',
      'tenant-1',
      managerActor,
      { decision: 'Approved' },
    );

    expect(approved?.status).toBe('Approved');
    expect(enforceComplianceMock).toHaveBeenCalledTimes(2);
    expect(prisma.shiftAssignment.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.shiftAssignment.create).toHaveBeenCalledTimes(2);
  });

  it('routes legacy /shift-requests Leave creation into unified LeaveRequest without touching ShiftRequest table', async () => {
    (prisma.shiftAssignment.count as jest.Mock).mockResolvedValue(0);
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({
      id: 'carer-1',
      fullName: 'Carer One',
      branches: [{ branchId: 'branch-1' }],
    });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.leaveRequest.create as jest.Mock).mockResolvedValue({
      id: 'lv-compat',
      tenantId: 'tenant-1',
      branchId: 'branch-1',
      staffId: 'carer-1',
      status: 'Pending',
      startDate: new Date('2026-06-28T00:00:00Z'),
      endDate: new Date('2026-06-29T00:00:00Z'),
      startTime: null,
      endTime: null,
      reason: 'Family event',
      adminNotes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const legacyCreated = await compatService.create(
      {
        type: 'Leave',
        startTime: '2026-06-28T00:00:00.000Z',
        endTime: '2026-06-29T23:59:59.000Z',
        reason: 'Family event',
      },
      'tenant-1',
      carerActor,
      'branch-1',
    );
    expect(legacyCreated.id).toBe('lv-compat');
    expect(prisma.shiftRequest.create).not.toHaveBeenCalled();
  });
});
