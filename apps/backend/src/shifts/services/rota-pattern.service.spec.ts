import { prisma } from '@repo/db';
import type { AuditService } from '../../audit/audit.service';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { RotaComplianceService } from './rota-compliance.service';
import { RotaPeriodService } from './rota-period.service';
import { RotaPatternService } from './rota-pattern.service';

jest.mock('@repo/db', () => ({
  prisma: {
    branch: { findFirst: jest.fn() },
    rotaPattern: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    shift: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    shiftRoleSlot: { create: jest.fn() },
    shiftAssignment: { create: jest.fn() },
    $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) =>
      Promise.resolve(cb(prisma)),
    ),
  },
}));

describe('RotaPatternService', () => {
  const auditEmitMock = jest.fn().mockResolvedValue(undefined);
  const mockAudit = {
    emit: auditEmitMock,
  } as unknown as AuditService;

  const mockCompliance = {
    evaluateCandidate: jest.fn(),
  } as unknown as RotaComplianceService;

  const mockPeriod = {
    assertPeriodNotLocked: jest.fn().mockResolvedValue(undefined),
  } as unknown as RotaPeriodService;

  const service = new RotaPatternService(mockCompliance, mockPeriod, mockAudit);

  const actor: AuthenticatedUser = {
    userId: 'mgr-1',
    email: 'mgr@care.uk',
    roleName: 'Manager',
  };

  const samplePattern = {
    id: 'pat-1',
    tenantId: 'tenant-1',
    branchId: 'branch-1',
    wingId: 'wing-1',
    schemeId: null,
    name: '2-Week Nursing Early Pattern',
    cycleWeeks: 2,
    slots: [
      {
        id: 'ps-1',
        weekIndex: 0,
        dayOfWeek: 1, // Monday
        startTime: '07:00',
        endTime: '15:00',
        shiftTypeId: null,
        shiftCategory: 'NursingFloor',
        wingId: 'wing-1',
        schemeId: null,
        residentIds: [],
        operationalRole: 'RegisteredNurse',
        requiredCount: 1,
        defaultUserId: 'rn-1',
        isNurseInCharge: true,
        isShiftLeader: false,
        requiresNmcPin: true,
        requiresMedsCompetent: true,
        breakMinutes: 30,
        isBreakPaid: false,
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.branch.findFirst as jest.Mock).mockResolvedValue({
      id: 'branch-1',
    });
    (prisma.rotaPattern.findFirst as jest.Mock).mockResolvedValue(
      samplePattern,
    );
  });

  it('previews rolling pattern without writing shifts and reports duplicates + compliance warnings', async () => {
    (prisma.shift.findMany as jest.Mock).mockResolvedValue([]);
    (mockCompliance.evaluateCandidate as jest.Mock).mockResolvedValue({
      allowed: true,
      requiresOverrideReason: false,
      hardBlocks: [],
      overridesRequired: [],
      advisories: [
        {
          code: 'CONTRACTED_HOURS_EXCEEDED',
          level: 'Advisory',
          message: 'Over 37.5h',
        },
      ],
      findings: [
        {
          code: 'CONTRACTED_HOURS_EXCEEDED',
          level: 'Advisory',
          message: 'Over 37.5h',
        },
      ],
    });

    const preview = await service.previewPattern(
      'pat-1',
      'tenant-1',
      {
        fromDate: '2026-06-15',
        toDate: '2026-06-21',
        skipDuplicates: true,
        publishImmediately: false,
      },
      'mgr-1',
    );

    expect(preview.shifts).toHaveLength(1);
    expect(
      preview.shifts.filter((s) => s.duplicateConflictShiftIds.length > 0),
    ).toHaveLength(0);
    expect(Object.keys(preview.compliancePreview)).toHaveLength(1);
    expect(prisma.shift.create).not.toHaveBeenCalled();
  });

  it('applies rolling pattern transactionally and leaves slot Open when default worker hits HardBlock', async () => {
    (prisma.shift.findMany as jest.Mock).mockResolvedValue([]);
    (mockCompliance.evaluateCandidate as jest.Mock).mockResolvedValue({
      allowed: false,
      requiresOverrideReason: false,
      hardBlocks: [
        {
          code: 'APPROVED_LEAVE_CLASH',
          level: 'HardBlock',
          message: 'On leave',
        },
      ],
      overridesRequired: [],
      advisories: [],
      findings: [
        {
          code: 'APPROVED_LEAVE_CLASH',
          level: 'HardBlock',
          message: 'On leave',
        },
      ],
    });
    (prisma.shift.create as jest.Mock).mockResolvedValue({
      id: 'sh-created-1',
    });
    (prisma.shiftRoleSlot.create as jest.Mock).mockResolvedValue({
      id: 'slot-created-1',
    });

    const applied = await service.applyPattern(
      'pat-1',
      'tenant-1',
      {
        fromDate: '2026-06-15',
        toDate: '2026-06-21',
        skipDuplicates: true,
        publishImmediately: false,
      },
      actor,
    );

    expect(applied.createdShiftsCount).toBe(1);
    expect(applied.unassignedDueToHardBlock).toHaveLength(1);
    expect(prisma.shiftRoleSlot.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          slotStatus: 'Open',
          assignedUserId: null,
          requiresNmcPin: true,
        }),
      }),
    );
    expect(prisma.shiftAssignment.create).not.toHaveBeenCalled();
    expect(auditEmitMock).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: 'ROTA_PATTERN_APPLIED' }),
    );
  });
});
