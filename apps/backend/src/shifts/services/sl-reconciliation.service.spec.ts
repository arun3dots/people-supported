import { BadRequestException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type { AuditService } from '../../audit/audit.service';
import { SlReconciliationService } from './sl-reconciliation.service';

jest.mock('@repo/db', () => ({
  prisma: {
    branch: { findFirst: jest.fn() },
    commissionedHoursBudget: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    scheme: { findMany: jest.fn() },
    resident: { findMany: jest.fn() },
    shift: { findMany: jest.fn() },
  },
}));

describe('SlReconciliationService (Module 4)', () => {
  const auditEmitMock = jest.fn().mockResolvedValue(undefined);
  const mockAudit = { emit: auditEmitMock } as unknown as AuditService;
  const service = new SlReconciliationService(mockAudit);

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.branch.findFirst as jest.Mock).mockResolvedValue({
      id: 'branch-sl',
    });
  });

  it('validates budget creation requires schemeId or residentId and effectiveTo >= effectiveFrom', async () => {
    await expect(
      service.createBudget(
        'tenant-1',
        'branch-sl',
        {
          effectiveFrom: '2026-06-01',
          sharedCoreHoursPerWeek: 40,
          oneToOneHoursPerWeek: 0,
          twoToOneHoursPerWeek: 0,
          sleepInNightsPerWeek: 0,
          wakingNightHoursPerWeek: 0,
        },
        'mgr-1',
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createBudget(
        'tenant-1',
        'branch-sl',
        {
          schemeId: 'scheme-1',
          effectiveFrom: '2026-06-10',
          effectiveTo: '2026-06-01',
          sharedCoreHoursPerWeek: 0,
          oneToOneHoursPerWeek: 0,
          twoToOneHoursPerWeek: 0,
          sleepInNightsPerWeek: 0,
          wakingNightHoursPerWeek: 0,
        },
        'mgr-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('reconciles explicit budgets + fallbacks without double-counting 2:1 hours and exports LA CSV', async () => {
    // 1 week: 2026-06-15..2026-06-21 (7 days = 1.0 week)
    (prisma.commissionedHoursBudget.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'bud-res-1',
        schemeId: null,
        residentId: 'res-1',
        commissioningLa: 'Kent County Council',
        poReference: 'PO-9910',
        sharedCoreHoursPerWeek: 0,
        oneToOneHoursPerWeek: 10,
        twoToOneHoursPerWeek: 8,
        sleepInNightsPerWeek: 1,
        wakingNightHoursPerWeek: 0,
        scheme: null,
        resident: { id: 'res-1', fullName: 'Sam Tenant' },
      },
    ]);
    // Fallback Scheme budget
    (prisma.scheme.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'scheme-1',
        name: 'Maple Supported Flats',
        commissioningLa: 'Kent County Council',
        commissionedHours: 35,
      },
    ]);
    (prisma.resident.findMany as jest.Mock).mockResolvedValue([]);

    (prisma.shift.findMany as jest.Mock).mockResolvedValue([
      // 2:1 shift of 4h with 2 assigned slots -> counts as 4h (NOT 8h) toward 2:1 package
      {
        id: 'sh-2to1',
        schemeId: 'scheme-1',
        targetResidentIds: ['res-1'],
        startTime: new Date('2026-06-15T09:00:00Z'),
        endTime: new Date('2026-06-15T13:00:00Z'),
        status: 'Published',
        shiftCategory: 'TwoToOne',
        requiredHeadcount: 2,
        breakDurationMinutes: 0,
        isBreakPaid: true,
        isSleepIn: false,
        slots: [
          {
            id: 's1',
            slotStatus: 'Assigned',
            isSupernumerary: false,
            assignedUserId: 'u1',
            assignedResidentIds: ['res-1'],
          },
          {
            id: 's2',
            slotStatus: 'Assigned',
            isSupernumerary: false,
            assignedUserId: 'u2',
            assignedResidentIds: ['res-1'],
          },
        ],
        staffLogs: [
          {
            userId: 'u1',
            slotId: 's1',
            actualStartTime: new Date('2026-06-15T09:00:00Z'),
            actualEndTime: new Date('2026-06-15T13:00:00Z'),
            adjustedStartTime: null,
            adjustedEndTime: null,
            adjustedBreakMinutes: null,
            disturbedSleepMinutes: 0,
            attendanceStatus: 'Approved',
          },
          {
            userId: 'u2',
            slotId: 's2',
            actualStartTime: new Date('2026-06-15T09:00:00Z'),
            actualEndTime: new Date('2026-06-15T13:00:00Z'),
            adjustedStartTime: null,
            adjustedEndTime: null,
            adjustedBreakMinutes: null,
            disturbedSleepMinutes: 0,
            attendanceStatus: 'Approved',
          },
        ],
      },
      // Sleep-in with 60m disturbed sleep -> 1 sleep-in night + 1.0 disturbed waking hour
      {
        id: 'sh-sleep',
        schemeId: 'scheme-1',
        targetResidentIds: ['res-1'],
        startTime: new Date('2026-06-15T22:00:00Z'),
        endTime: new Date('2026-06-16T07:00:00Z'),
        status: 'Published',
        shiftCategory: 'SleepIn',
        requiredHeadcount: 1,
        breakDurationMinutes: 0,
        isBreakPaid: true,
        isSleepIn: true,
        slots: [
          {
            id: 's3',
            slotStatus: 'Assigned',
            isSupernumerary: false,
            assignedUserId: 'u3',
            assignedResidentIds: ['res-1'],
          },
        ],
        staffLogs: [
          {
            userId: 'u3',
            slotId: 's3',
            actualStartTime: new Date('2026-06-15T22:00:00Z'),
            actualEndTime: new Date('2026-06-16T07:00:00Z'),
            adjustedStartTime: null,
            adjustedEndTime: null,
            adjustedBreakMinutes: null,
            disturbedSleepMinutes: 60,
            attendanceStatus: 'Approved',
          },
        ],
      },
    ]);

    const report = await service.getReconciliation('tenant-1', 'branch-sl', {
      from: '2026-06-15',
      to: '2026-06-21',
    });

    expect(report.rows).toHaveLength(2);
    const residentRow = report.rows.find((r) => r.residentId === 'res-1');
    const schemeRow = report.rows.find((r) => r.schemeId === 'scheme-1');
    expect(residentRow).toBeDefined();
    expect(schemeRow).toBeDefined();
    const twoToOneMetrics = residentRow?.categories.find(
      (c) => c.category === 'TwoToOne',
    );
    expect(twoToOneMetrics?.rosteredSupport).toBe(4);
    expect(twoToOneMetrics?.deliveredSupport).toBe(4);
    expect(residentRow?.totalSleepInNightsDelivered).toBe(1);
    expect(residentRow?.totalDisturbedSleepHours).toBe(1);

    const csv = await service.exportReconciliationCsv(
      'tenant-1',
      'branch-sl',
      { from: '2026-06-15', to: '2026-06-21' },
      'mgr-1',
    );
    expect(csv.rowCount).toBe(2);
    expect(csv.content).toContain('commissioning_la');
    expect(csv.content).toContain('Kent County Council');
    expect(csv.content).toContain('PO-9910');
    expect(auditEmitMock).toHaveBeenCalledWith(
      expect.objectContaining({
        categoryType: 'DATA_ACCESS',
        actionType: 'DATA_EXPORTED',
      }),
    );
  });
});
