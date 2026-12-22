import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { prisma } from '@repo/db';
import { EMPTY_ROLE_PERMISSIONS } from '@repo/schema';
import type { AuditService } from '../../audit/audit.service';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { RotaPolicyService } from './rota-policy.service';
import { SafeStaffingService } from './safe-staffing.service';
import { RotaPeriodService } from './rota-period.service';

jest.mock('@repo/db', () => ({
  prisma: {
    branch: { findFirst: jest.fn(), update: jest.fn() },
    wing: { findFirst: jest.fn(), update: jest.fn() },
    branchRotaPolicy: { findFirst: jest.fn(), upsert: jest.fn() },
    safeStaffingRule: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    shift: { findMany: jest.fn(), updateMany: jest.fn() },
    rotaPeriod: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) =>
      Promise.resolve(cb(prisma)),
    ),
  },
}));

describe('RotaPolicyService, SafeStaffingService & RotaPeriodService', () => {
  const auditEmitMock = jest.fn().mockResolvedValue(undefined);
  const mockAudit = {
    emit: auditEmitMock,
  } as unknown as AuditService;

  const policyService = new RotaPolicyService(mockAudit);
  const safeStaffingService = new SafeStaffingService(policyService, mockAudit);
  const periodService = new RotaPeriodService(
    policyService,
    safeStaffingService,
    mockAudit,
  );

  const managerActor: AuthenticatedUser = {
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

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.branch.findFirst as jest.Mock).mockResolvedValue({
      id: 'branch-1',
      name: 'Willow Court',
      careSetting: 'DualRegistered',
      latitude: null,
      longitude: null,
      geofenceRadiusMeters: 250,
      tenant: { careHomeType: 'Nursing' },
      rotaPolicy: null,
      wings: [
        {
          id: 'wing-nursing',
          name: 'Cedar Nursing Wing',
          careSettingOverride: 'NursingCare',
          latitude: null,
          longitude: null,
          geofenceRadiusMeters: null,
        },
        {
          id: 'wing-res',
          name: 'Oak Residential Wing',
          careSettingOverride: 'ResidentialCare',
          latitude: null,
          longitude: null,
          geofenceRadiusMeters: null,
        },
      ],
    });
    (prisma.branchRotaPolicy.findFirst as jest.Mock).mockResolvedValue(null);
  });

  it('resolves wing careSettingOverride over DualRegistered branch setting with correct terminology', async () => {
    const ctx = await policyService.getPolicyForBranch('tenant-1', 'branch-1');

    expect(ctx.careSetting).toBe('DualRegistered');
    expect(ctx.wings[0].effectiveCareSetting).toBe('NursingCare');
    expect(ctx.wings[1].effectiveCareSetting).toBe('ResidentialCare');
    expect(
      ctx.defaultOperationalRoles.some((r) => r.code === 'RegisteredNurse'),
    ).toBe(true);
  });

  it('detects safe-staffing RN gaps and blocks publishPeriod without authorized override', async () => {
    (prisma.safeStaffingRule.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'rule-1',
        name: 'Nursing Day RN Minimum',
        branchId: 'branch-1',
        wingId: null,
        schemeId: null,
        residentId: null,
        shiftBand: 'LongDay',
        dayOfWeek: null,
        startTime: '07:00',
        endTime: '19:00',
        shiftCategory: null,
        minStaffCount: 2,
        roleRequirements: [
          {
            operationalRole: 'RegisteredNurse',
            minCount: 1,
            requiresNurseInCharge: true,
          },
        ],
        isActive: true,
      },
    ]);
    const draftShift = {
      id: 'sh-draft-1',
      branchId: 'branch-1',
      wingId: null,
      schemeId: null,
      startTime: new Date('2026-06-15T07:00:00Z'),
      endTime: new Date('2026-06-15T19:00:00Z'),
      status: 'Draft',
      shiftCategory: 'NursingFloor',
      careType: null,
      slots: [
        {
          slotStatus: 'Assigned',
          operationalRole: 'HealthcareAssistant',
          isSupernumerary: false,
          isNurseInCharge: false,
          isShiftLeader: false,
          requiresMedsCompetent: false,
          assignedUserId: 'hca-1',
          agencyBookingId: null,
        },
      ],
      assignments: [],
    };
    (prisma.shift.findMany as jest.Mock).mockResolvedValue([draftShift]);
    (prisma.rotaPeriod.findFirst as jest.Mock).mockResolvedValue(null);

    // Without overrideSafeStaffingReason -> blocked
    await expect(
      periodService.publishPeriod(
        'tenant-1',
        'branch-1',
        { weekStartDate: '2026-06-15' },
        managerActor,
      ),
    ).rejects.toThrow(BadRequestException);

    // With overrideSafeStaffingReason + rota.overrideCompliance -> publishes Draft shifts & upserts period
    (prisma.shift.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.rotaPeriod.upsert as jest.Mock).mockResolvedValue({
      id: 'period-1',
      status: 'Published',
      publishedAt: new Date(),
    });

    const published = await periodService.publishPeriod(
      'tenant-1',
      'branch-1',
      {
        weekStartDate: '2026-06-15',
        overrideSafeStaffingReason:
          'Agency RN request pending confirmation for 07:00',
      },
      managerActor,
    );

    expect(published.publishedShiftCount).toBe(1);
    expect(published.safeStaffingGaps.totalGaps).toBeGreaterThan(0);
    expect(prisma.shift.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'Published' }),
      }),
    );
    expect(auditEmitMock).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: 'ROTA_PERIOD_PUBLISHED' }),
    );
  });

  it('enforces locked-period write guard and requires unlockReason on unlock', async () => {
    (prisma.rotaPeriod.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'period-locked',
      weekStartDate: new Date('2026-06-01T00:00:00.000Z'),
      status: 'Locked',
    });

    await expect(
      periodService.assertPeriodNotLocked(
        'tenant-1',
        'branch-1',
        new Date('2026-06-03T07:00:00Z'),
        new Date('2026-06-03T15:00:00Z'),
      ),
    ).rejects.toThrow(ForbiddenException);

    // Unlocking with valid reason transitions Locked -> Published and audits
    (prisma.rotaPeriod.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'period-locked',
      weekStartDate: new Date('2026-06-01T00:00:00.000Z'),
      status: 'Locked',
      publishedAt: new Date('2026-05-30T10:00:00Z'),
    });
    (prisma.rotaPeriod.update as jest.Mock).mockResolvedValue({
      id: 'period-locked',
      status: 'Published',
      unlockReason: 'Payroll adjustment required for sleep-in disturbance',
    });

    const unlocked = await periodService.unlockPeriod(
      'tenant-1',
      'branch-1',
      {
        weekStartDate: '2026-06-01',
        unlockReason: 'Payroll adjustment required for sleep-in disturbance',
      },
      'mgr-1',
    );
    expect(unlocked.status).toBe('Published');
    expect(auditEmitMock).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: 'ROTA_PERIOD_UNLOCKED' }),
    );
  });
});
