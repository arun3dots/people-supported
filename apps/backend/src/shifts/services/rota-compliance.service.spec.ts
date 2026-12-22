import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { prisma } from '@repo/db';
import { EMPTY_ROLE_PERMISSIONS } from '@repo/schema';
import type { AuditService } from '../../audit/audit.service';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { RotaPolicyService } from './rota-policy.service';
import { RotaComplianceService } from './rota-compliance.service';

jest.mock('@repo/db', () => ({
  prisma: {
    branch: { findFirst: jest.fn() },
    branchRotaPolicy: { findFirst: jest.fn() },
    user: { findFirst: jest.fn() },
    shiftAssignment: { findMany: jest.fn() },
    leaveRequest: { findMany: jest.fn() },
    staffAvailability: { findMany: jest.fn() },
    resident: { findMany: jest.fn() },
  },
}));

describe('RotaComplianceService (3-tier enforcement)', () => {
  const auditEmitMock = jest.fn().mockResolvedValue(undefined);
  const mockAudit = {
    emit: auditEmitMock,
  } as unknown as AuditService;

  const policyService = new RotaPolicyService(mockAudit);
  const service = new RotaComplianceService(policyService, mockAudit);

  const shiftSlot = {
    shiftId: 'shift-target',
    startTime: new Date('2026-06-15T07:00:00Z'),
    endTime: new Date('2026-06-15T15:00:00Z'),
    shiftCategory: 'NursingFloor',
    operationalRole: 'CareAssistant',
    requiresNmcPin: false,
    requiresMedsCompetent: false,
    residentIds: [],
  };

  const baseCompliantUser = () => ({
    id: 'staff-1',
    fullName: 'Claire Care',
    isActive: true,
    profile: {
      nmcPin: '98B4567E' as string | null,
      nmcPinExpiry: new Date('2028-01-01T00:00:00Z'),
      wtrOptOut: true,
      contractedHoursPerWeek: 40,
    },
    rightToWork: {
      rtwStatus: 'Verified',
      expiryDate: new Date('2028-01-01T00:00:00Z'),
      maxHoursPerWeek: null as number | null,
    },
    dbsCheck: {
      status: 'Clear',
      expiryDate: new Date('2028-01-01T00:00:00Z'),
    } as { status: string; expiryDate: Date } | null,
    certifications: [],
    staffTrainings: [],
    healthClearance: { status: 'Cleared', notes: null as string | null },
  });

  const managerWithOverride: AuthenticatedUser = {
    userId: 'mgr-1',
    email: 'mgr@care.uk',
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

  const coordinatorNoOverride: AuthenticatedUser = {
    userId: 'coord-1',
    email: 'coord@care.uk',
    roleName: 'Carer',
    permissions: {
      ...EMPTY_ROLE_PERMISSIONS,
      rota: {
        read: true,
        write: true,
        delete: false,
        publish: false,
        overrideCompliance: false,
        manageAgency: false,
        manageRequests: false,
        managePolicy: false,
      },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.branchRotaPolicy.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.branch.findFirst as jest.Mock).mockResolvedValue({
      id: 'branch-1',
      careSetting: 'NursingCare',
    });
    (prisma.shiftAssignment.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.staffAvailability.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.resident.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.user.findFirst as jest.Mock).mockResolvedValue(baseCompliantUser());
  });

  it('HardBlocks an RN slot when NMC PIN is missing or expired even with an overrideReason', async () => {
    const user = baseCompliantUser();
    user.profile.nmcPin = null;
    (prisma.user.findFirst as jest.Mock).mockResolvedValue(user);

    await expect(
      service.enforceCompliance({
        tenantId: 'tenant-1',
        branchId: 'branch-1',
        userId: 'staff-1',
        actor: managerWithOverride,
        overrideReason: 'Emergency cover needed',
        slot: {
          ...shiftSlot,
          operationalRole: 'RegisteredNurse',
          requiresNmcPin: true,
        },
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'COMPLIANCE_HARD_BLOCK',
      }),
    });
  });

  it('HardBlocks when worker is on Approved Leave or in resident doNotAssignIds', async () => {
    (prisma.leaveRequest.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'leave-1',
        status: 'Approved',
        startDate: new Date('2026-06-15T00:00:00Z'),
        endDate: new Date('2026-06-15T23:59:59Z'),
        isPartialDay: false,
        startTime: null,
        endTime: null,
      },
    ]);
    (prisma.resident.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'res-1',
        fullName: 'Arthur Smith',
        doNotAssignIds: ['staff-1'],
        preferredCarerIds: [],
        requiredCertifications: [],
      },
    ]);

    const res = await service.evaluateCandidate({
      tenantId: 'tenant-1',
      branchId: 'branch-1',
      userId: 'staff-1',
      slot: { ...shiftSlot, residentIds: ['res-1'] },
    });

    const codes = res.hardBlocks.map((f) => f.code);
    expect(codes).toContain('APPROVED_LEAVE_CLASH');
    expect(codes).toContain('RESIDENT_DO_NOT_ASSIGN');
  });

  it('requires overrideReason AND rota.overrideCompliance for OverrideWithReason findings (missing DBS)', async () => {
    const user = baseCompliantUser();
    user.dbsCheck = null as unknown as typeof user.dbsCheck;
    (prisma.user.findFirst as jest.Mock).mockResolvedValue(user);

    // 1. Missing overrideReason -> BadRequestException
    await expect(
      service.enforceCompliance({
        tenantId: 'tenant-1',
        branchId: 'branch-1',
        userId: 'staff-1',
        actor: managerWithOverride,
        slot: shiftSlot,
      }),
    ).rejects.toThrow(BadRequestException);

    // 2. Reason provided, but caller lacks rota.overrideCompliance -> ForbiddenException
    await expect(
      service.enforceCompliance({
        tenantId: 'tenant-1',
        branchId: 'branch-1',
        userId: 'staff-1',
        actor: coordinatorNoOverride,
        overrideReason: 'Supervised shadowed shift pending DBS certificate',
        slot: shiftSlot,
      }),
    ).rejects.toThrow(ForbiddenException);

    // 3. Authorized manager + valid reason -> succeeds with flagCompliance + audit event
    const outcome = await service.enforceCompliance({
      tenantId: 'tenant-1',
      branchId: 'branch-1',
      userId: 'staff-1',
      actor: managerWithOverride,
      overrideReason: 'Supervised shadowed shift pending DBS certificate',
      slot: shiftSlot,
    });

    expect(outcome.flagCompliance).toBe(true);
    expect(outcome.overrideById).toBe('mgr-1');
    expect(outcome.overrideReason).toContain('Supervised shadowed shift');
    expect(auditEmitMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: 'ROTA_COMPLIANCE_OVERRIDDEN',
      }),
    );
  });

  it('permits audited Manager self-assignment when policy allowManagerSelfAssign=true and flags restricted HealthClearance as Advisory', async () => {
    const user = baseCompliantUser();
    user.id = 'mgr-1';
    user.fullName = 'Mary Manager';
    user.healthClearance = { status: 'Restricted', notes: 'No heavy lifting' };
    (prisma.user.findFirst as jest.Mock).mockResolvedValue(user);
    (prisma.branchRotaPolicy.findFirst as jest.Mock).mockResolvedValue({
      allowManagerSelfAssign: true,
      complianceRules: {},
      earlyClockInMinutes: 30,
      lateClockInGraceMinutes: 15,
      defaultBreakMinutes: 30,
      breaksPaid: false,
      expiringSoonWarningDays: 30,
    });

    const outcome = await service.enforceCompliance({
      tenantId: 'tenant-1',
      branchId: 'branch-1',
      userId: 'mgr-1',
      actor: managerWithOverride,
      slot: shiftSlot,
    });

    expect(outcome.result.allowed).toBe(true);
    expect(outcome.result.advisories.map((a) => a.code)).toEqual(
      expect.arrayContaining([
        'MANAGER_SELF_ASSIGNMENT',
        'CREDENTIAL_EXPIRING_SOON',
      ]),
    );
    expect(auditEmitMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: 'ROTA_MANAGER_SELF_ASSIGNED',
      }),
    );
  });
});
