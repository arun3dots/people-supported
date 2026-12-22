import { rawPrisma } from '@repo/db';
import { CarePlanDailyTaskService } from './care-plan-daily-task.service';
import type { RotaReadFacade } from '../rota-read/rota-read.facade';

jest.mock('@repo/db', () => ({
  rawPrisma: {
    dailyTask: { findMany: jest.fn() },
  },
  Prisma: {},
}));

describe('CarePlanDailyTaskService.getCarerShiftTasks', () => {
  const getAssignedResidentIdsMock = jest.fn();
  const mockRotaRead = {
    getAssignedResidentIdsForUserInWindow: getAssignedResidentIdsMock,
  } as unknown as RotaReadFacade;
  const service = new CarePlanDailyTaskService(
    {} as never,
    {} as never,
    mockRotaRead,
  );
  const mockedPrisma = rawPrisma as unknown as {
    dailyTask: { findMany: jest.Mock };
  };
  const dailyTaskQuery = mockedPrisma.dailyTask.findMany;
  const date = new Date('2026-10-30T12:00:00.000Z');

  beforeEach(() => {
    jest.clearAllMocks();
    getAssignedResidentIdsMock.mockResolvedValue(['assigned-resident']);
    dailyTaskQuery.mockResolvedValue([]);
  });

  it('delegates resident scope resolution to RotaReadFacade and includes direct carer tasks', async () => {
    await service.getCarerShiftTasks('tenant-1', 'carer-1', undefined, date);

    expect(getAssignedResidentIdsMock).toHaveBeenCalledWith(
      'tenant-1',
      'carer-1',
      expect.any(Date),
      expect.any(Date),
    );
    expect(dailyTaskQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          resident: { tenantId: 'tenant-1' },
          OR: [
            { residentId: { in: ['assigned-resident'] } },
            { assignedStaffId: 'carer-1' },
          ],
        }),
      }),
    );
  });

  it('limits to direct staff tasks when RotaReadFacade returns no shift-assigned residents', async () => {
    getAssignedResidentIdsMock.mockResolvedValue([]);

    await service.getCarerShiftTasks('tenant-1', 'carer-1', undefined, date);

    expect(dailyTaskQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ assignedStaffId: 'carer-1' }],
        }),
      }),
    );
  });

  it('keeps a requested resident filter in addition to the carer access scope', async () => {
    await service.getCarerShiftTasks(
      'tenant-1',
      'carer-1',
      undefined,
      date,
      'requested-resident',
    );

    expect(dailyTaskQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          residentId: 'requested-resident',
          OR: [
            { residentId: { in: ['assigned-resident'] } },
            { assignedStaffId: 'carer-1' },
          ],
        }),
      }),
    );
  });

  it('returns tasks only for residents assigned to the authenticated carer', async () => {
    await service.getCarerAssignedResidentTasks(
      'tenant-1',
      'carer-1',
      undefined,
      date,
    );

    expect(getAssignedResidentIdsMock).not.toHaveBeenCalled();
    expect(dailyTaskQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          resident: {
            tenantId: 'tenant-1',
            deletedAt: null,
            OR: [
              { keyworkerId: 'carer-1' },
              { staff: { some: { id: 'carer-1' } } },
            ],
          },
        }),
      }),
    );
  });

  it('does not include tasks assigned directly to the carer for unrelated residents', async () => {
    await service.getCarerAssignedResidentTasks(
      'tenant-1',
      'carer-1',
      undefined,
      date,
    );

    const taskQuery = dailyTaskQuery.mock.calls[0]?.[0];
    expect(taskQuery.where).not.toHaveProperty('assignedStaffId');
    expect(taskQuery.where.resident.OR).toEqual([
      { keyworkerId: 'carer-1' },
      { staff: { some: { id: 'carer-1' } } },
    ]);
  });
});
