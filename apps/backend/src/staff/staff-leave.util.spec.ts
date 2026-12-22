import { prisma } from '@repo/db';
import { getStaffOnLeaveIds } from './staff-leave.util';

jest.mock('@repo/db', () => ({
  prisma: {
    leaveRequest: { findMany: jest.fn() },
  },
}));

describe('getStaffOnLeaveIds', () => {
  const users = [
    { id: 'staff-1', tenantId: 'tenant-1' },
    { id: 'staff-2', tenantId: 'tenant-1' },
  ];

  beforeEach(() => jest.clearAllMocks());

  it('evaluates inclusive UK calendar-day bounds during BST and deduplicates staff IDs', async () => {
    jest.mocked(prisma.leaveRequest.findMany).mockResolvedValue([
      {
        id: 'leave-1',
        staffId: 'staff-1',
        status: 'Approved',
        startDate: new Date('2026-07-11T00:00:00.000Z'),
        endDate: new Date('2026-07-11T00:00:00.000Z'),
        isPartialDay: false,
        startTime: null,
        endTime: null,
      },
      {
        id: 'leave-2',
        staffId: 'staff-1',
        status: 'Approved',
        startDate: new Date('2026-07-11T00:00:00.000Z'),
        endDate: new Date('2026-07-12T00:00:00.000Z'),
        isPartialDay: false,
        startTime: null,
        endTime: null,
      },
      {
        id: 'leave-3',
        staffId: 'staff-2',
        status: 'Approved',
        startDate: new Date('2026-07-10T00:00:00.000Z'),
        endDate: new Date('2026-07-11T00:00:00.000Z'),
        isPartialDay: true,
        startTime: new Date('2026-07-10T22:00:00.000Z'),
        endTime: new Date('2026-07-11T06:00:00.000Z'),
      },
    ] as unknown as Awaited<ReturnType<typeof prisma.leaveRequest.findMany>>);

    // 2026-07-10T23:30:00Z is 2026-07-11 00:30 BST (UK calendar day 2026-07-11)
    const now = new Date('2026-07-10T23:30:00Z');
    const result = await getStaffOnLeaveIds(users, 'branch-1', now);

    expect([...result]).toEqual(['staff-1', 'staff-2']);
    expect(prisma.leaveRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          staffId: { in: ['staff-1', 'staff-2'] },
          status: 'Approved',
          deletedAt: null,
        }),
      }),
    );
  });

  it('excludes leave that ended on the previous UK calendar day', async () => {
    jest.mocked(prisma.leaveRequest.findMany).mockResolvedValue([
      {
        id: 'leave-past',
        staffId: 'staff-1',
        status: 'Approved',
        startDate: new Date('2026-07-09T00:00:00.000Z'),
        endDate: new Date('2026-07-10T00:00:00.000Z'),
        isPartialDay: false,
        startTime: null,
        endTime: null,
      },
    ] as unknown as Awaited<ReturnType<typeof prisma.leaveRequest.findMany>>);

    // 2026-07-10T23:30:00Z is 2026-07-11 00:30 BST — after 2026-07-10 23:59:59.999 BST
    const result = await getStaffOnLeaveIds(
      users,
      'branch-1',
      new Date('2026-07-10T23:30:00Z'),
    );
    expect(result).toEqual(new Set());
  });

  it('returns no staff on leave after records are cancelled or no longer current', async () => {
    jest.mocked(prisma.leaveRequest.findMany).mockResolvedValue([]);
    expect(await getStaffOnLeaveIds(users, 'branch-1')).toEqual(new Set());
  });

  it('skips leave queries when no staff are in scope', async () => {
    expect(await getStaffOnLeaveIds([], 'branch-1')).toEqual(new Set());
    expect(prisma.leaveRequest.findMany).not.toHaveBeenCalled();
  });
});
