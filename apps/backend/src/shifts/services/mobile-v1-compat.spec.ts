import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type { AuditService } from '../../audit/audit.service';
import { ShiftExecutionService } from './shift-execution.service';
import { ShiftDetailsService } from './shift-details.service';
import { ShiftQueryService } from './shift-query.service';

jest.mock('@repo/db', () => ({
  prisma: {
    shift: { findFirst: jest.fn(), findMany: jest.fn() },
    shiftAssignment: { findFirst: jest.fn(), findMany: jest.fn() },
    branchRotaPolicy: { findFirst: jest.fn() },
    staffShiftLog: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    shiftHandover: { create: jest.fn(), findMany: jest.fn() },
    user: { findFirst: jest.fn() },
    resident: { findMany: jest.fn() },
    incident: { count: jest.fn() },
    $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) =>
      Promise.resolve(cb(prisma)),
    ),
  },
}));

describe('Mobile-v1 6-endpoint backward compatibility & execution guards', () => {
  const auditEmitMock = jest.fn().mockResolvedValue(undefined);
  const mockAudit = { emit: auditEmitMock } as unknown as AuditService;

  const execService = new ShiftExecutionService(mockAudit);
  const detailsService = new ShiftDetailsService();
  const queryService = new ShiftQueryService();

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .useFakeTimers()
      .setSystemTime(new Date('2026-06-20T06:50:00Z').getTime());
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('blocks unassigned clock-in, forbids fabricating Completed log on end, and preserves falsy-zero tasks + disturbed sleep', async () => {
    const shift = {
      id: 'sh-1',
      tenantId: 'tenant-1',
      branchId: 'branch-1',
      status: 'Published',
      startTime: new Date('2026-06-20T07:00:00Z'),
      endTime: new Date('2026-06-20T15:00:00Z'),
      type: { name: 'Early' },
      wing: null,
      branch: {
        geofenceLat: 51.5,
        geofenceLng: -0.1,
        geofenceRadiusMeters: 200,
      },
    };
    (prisma.shift.findFirst as jest.Mock).mockResolvedValue(shift);
    (prisma.shiftAssignment.findFirst as jest.Mock).mockResolvedValueOnce(null);

    await expect(
      execService.startShiftLog('sh-1', 'tenant-1', 'intruder'),
    ).rejects.toThrow(ForbiddenException);

    (prisma.shiftAssignment.findFirst as jest.Mock).mockResolvedValue({
      id: 'a1',
      slotId: 'sl-1',
    });
    (prisma.staffShiftLog.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(
      execService.endShiftLog('sh-1', 'tenant-1', 'carer-1', {}),
    ).rejects.toThrow(BadRequestException);

    (prisma.staffShiftLog.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'log-1',
      shiftId: 'sh-1',
      userId: 'carer-1',
      slotId: 'sl-1',
      status: 'Started',
      handoverNotes: null,
    });
    (prisma.staffShiftLog.update as jest.Mock).mockResolvedValue({
      id: 'log-1',
      status: 'Completed',
      tasksTotal: 0,
      tasksCompleted: 0,
      disturbedSleepMinutes: 45,
    });

    await execService.endShiftLog('sh-1', 'tenant-1', 'carer-1', {
      tasksTotal: 0,
      tasksCompleted: 0,
      handoverNotes: 'Calm night, 1 disturbance at 03:00',
      disturbedSleepMinutes: 45,
      disturbedSleepNotes: 'Assisted resident back to bed',
    });

    expect(prisma.staffShiftLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tasksTotal: 0,
          tasksCompleted: 0,
          disturbedSleepMinutes: 45,
          disturbedSleepNotes: 'Assisted resident back to bed',
        }),
      }),
    );
    expect(prisma.shiftHandover.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          shiftId: 'sh-1',
          authorUserId: 'carer-1',
          comment: 'Calm night, 1 disturbance at 03:00',
        }),
      }),
    );
  });

  it('preserves GET /shifts/my, GET /shifts/active (lastCompleted), GET /shifts/:id/details, and PATCH handover-notes', async () => {
    (prisma.shift.findMany as jest.Mock).mockResolvedValue([]);
    await queryService.findMyShifts('tenant-1', 'carer-1');
    expect(prisma.shift.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'Published',
          deletedAt: null,
        }),
      }),
    );

    (prisma.shift.findFirst as jest.Mock)
      .mockResolvedValueOnce({
        id: 'sh-1',
        tenantId: 'tenant-1',
        branchId: 'branch-1',
        wingId: 'wing-1',
        status: 'Published',
        startTime: new Date('2026-06-20T07:00:00Z'),
        endTime: new Date('2026-06-20T15:00:00Z'),
        type: { name: 'Early' },
        wing: { id: 'wing-1', name: 'Oak Wing' },
        assignments: [
          {
            userId: 'carer-1',
            assignedResidentIds: [],
            user: { id: 'carer-1', fullName: 'Carer One', email: 'c@c.uk' },
          },
        ],
        staffLogs: [],
      })
      .mockResolvedValueOnce({
        id: 'sh-next',
        startTime: new Date('2026-06-20T15:00:00Z'),
        endTime: new Date('2026-06-20T23:00:00Z'),
        type: { name: 'Late' },
        wing: { name: 'Oak Wing' },
        assignments: [
          {
            user: {
              id: 'carer-2',
              fullName: 'Incoming Carer',
              email: 'in@c.uk',
            },
          },
        ],
      });
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({
      role: { name: 'Carer' },
    });
    (prisma.resident.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.incident.count as jest.Mock).mockResolvedValue(0);
    (prisma.shift.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.staffShiftLog.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.shiftHandover.findMany as jest.Mock).mockResolvedValue([]);

    const details = (await detailsService.getShiftDetails(
      'sh-1',
      'tenant-1',
      'carer-1',
    )) as Record<string, unknown>;
    expect(details).toHaveProperty('previousShiftHandovers');
    expect(details).toHaveProperty('nextShift');
    expect((details.nextShift as Record<string, unknown>).id).toBe('sh-next');

    const completedShift = {
      id: 'sh-done',
      startTime: new Date('2026-06-20T01:00:00Z'),
      endTime: new Date('2026-06-20T06:00:00Z'),
      type: { name: 'Night' },
      wing: { name: 'Oak Wing' },
      assignments: [
        { userId: 'carer-1', assignedResidentIds: [], assignedRoomIds: [] },
      ],
      staffLogs: [
        {
          id: 'lg-done',
          status: 'Completed',
          actualStartTime: new Date('2026-06-20T01:00:00Z'),
          actualEndTime: new Date('2026-06-20T06:00:00Z'),
        },
      ],
    };
    (prisma.shift.findMany as jest.Mock)
      .mockResolvedValueOnce([completedShift])
      .mockResolvedValueOnce([completedShift]);
    const activeRes = await queryService.findActiveOrNextShift(
      'tenant-1',
      'carer-1',
    );
    expect(activeRes).toHaveProperty('active', null);
    expect(activeRes).toHaveProperty('next', null);
    expect((activeRes.lastCompleted as Record<string, unknown>)?.id).toBe(
      'sh-done',
    );

    (prisma.shiftAssignment.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'a1',
      slotId: 'sl-1',
    });
    (prisma.staffShiftLog.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'log-1',
      status: 'Started',
    });
    (prisma.staffShiftLog.update as jest.Mock).mockResolvedValueOnce({
      id: 'log-1',
      handoverNotes: 'Updated note',
    });
    await execService.updateHandoverNotes(
      'sh-1',
      'tenant-1',
      'carer-1',
      'Updated note',
    );
    expect(prisma.staffShiftLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'log-1' },
        data: { handoverNotes: 'Updated note' },
      }),
    );
    expect(auditEmitMock).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: 'HANDOVER_NOTE_ADDED' }),
    );
  });
});
