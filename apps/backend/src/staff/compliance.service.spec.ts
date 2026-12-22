import { prisma } from '@repo/db';
import type { AuditService } from '../audit/audit.service';
import type { S3StorageService } from '../storage/s3.service';
import { ComplianceService } from './compliance.service';

describe('ComplianceService RTW maxHoursPerWeek persistence', () => {
  const actor = {
    userId: 'admin-1',
    tenantId: 'tenant-1',
    email: 'admin@care.uk',
    roleName: 'Admin',
  };

  let service: ComplianceService;
  let emitMock: jest.Mock;

  beforeEach(() => {
    emitMock = jest.fn().mockResolvedValue(undefined);
    service = new ComplianceService(
      {} as unknown as S3StorageService,
      { emit: emitMock } as unknown as AuditService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('persists maxHoursPerWeek on create and update, and clears it when null is passed', async () => {
    jest.spyOn(prisma.rightToWorkCheck, 'findUnique').mockResolvedValue(null);
    const upsertSpy = jest
      .spyOn(prisma.rightToWorkCheck, 'upsert')
      .mockResolvedValue({
        id: 'rtw-1',
        userId: 'staff-1',
        maxHoursPerWeek: 20,
      } as never);

    await service.upsertRtw(
      'staff-1',
      {
        verificationType: 'Online Share Code',
        documentType: 'Student Visa',
        rtwStatus: 'Verified',
        maxHoursPerWeek: 20,
      },
      actor,
    );

    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'staff-1' },
        create: expect.objectContaining({
          maxHoursPerWeek: 20,
        }) as unknown,
        update: expect.objectContaining({
          maxHoursPerWeek: 20,
        }) as unknown,
      }),
    );

    upsertSpy.mockClear();
    await service.upsertRtw(
      'staff-1',
      {
        verificationType: 'Manual Document',
        rtwStatus: 'Verified',
        maxHoursPerWeek: null,
      },
      actor,
    );

    const clearCall = upsertSpy.mock.calls[0]?.[0] as {
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    };
    expect(clearCall.create.maxHoursPerWeek).toBeNull();
    expect(clearCall.update.maxHoursPerWeek).toBeNull();

    upsertSpy.mockClear();
    await service.upsertRtw(
      'staff-1',
      {
        verificationType: 'Manual Document',
        rtwStatus: 'Verified',
      },
      actor,
    );

    const omittedCall = upsertSpy.mock.calls[0]?.[0] as {
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    };
    expect(omittedCall.create.maxHoursPerWeek).toBeNull();
    expect('maxHoursPerWeek' in omittedCall.update).toBe(false);
  });
});
