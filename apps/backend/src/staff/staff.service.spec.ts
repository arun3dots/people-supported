import { prisma } from '@repo/db';
import type { AuditService } from '../audit/audit.service';
import type { S3StorageService } from '../common/services/s3-storage.service';
import type { MailService } from '../mail/mail.service';
import type { PasswordGeneratorService } from '../common/services/password-generator.service';
import { StaffService } from './staff.service';

describe('StaffService rota profile persistence', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const staffId = '22222222-2222-4222-8222-222222222222';
  const updaterId = '33333333-3333-4333-8333-333333333333';

  let service: StaffService;
  let emitMock: jest.Mock;

  beforeEach(() => {
    emitMock = jest.fn().mockResolvedValue(undefined);
    service = new StaffService(
      {} as unknown as MailService,
      { emit: emitMock } as unknown as AuditService,
      {} as unknown as S3StorageService,
      {} as unknown as PasswordGeneratorService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('persists contract, scheme/property, and all 8 rota profile fields on update', async () => {
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValue({
      id: staffId,
      tenantId,
      email: 'nurse@care.uk',
      roleId: 'role-nurse',
      isActive: true,
      profile: { qualifications: {} },
    } as never);
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValue({
      id: staffId,
      tenantId,
      isActive: true,
      profile: {
        contractType: 'Full-time',
        contractedHoursPerWeek: 37.5,
        schemeId: 'scheme-1',
        propertyId: 'prop-1',
        nmcPin: '14B0231E',
        nmcPinExpiry: new Date('2028-01-01T00:00:00.000Z'),
        nmcRevalidationDate: new Date('2029-01-01T00:00:00.000Z'),
        wtrOptOut: true,
        wtrOptOutSignedAt: new Date('2026-06-01T00:00:00.000Z'),
        isBankStaff: true,
        defaultOperationalRole: 'NurseInCharge',
        isDriver: true,
      },
    } as never);

    await service.update(
      staffId,
      {
        contractType: 'Full-time',
        contractedHoursPerWeek: 37.5,
        schemeId: 'scheme-1',
        propertyId: 'prop-1',
        nmcPin: ' 14b0231e ',
        nmcPinExpiry: '2028-01-01T00:00:00.000Z',
        nmcRevalidationDate: '2029-01-01T00:00:00.000Z',
        wtrOptOut: true,
        wtrOptOutSignedAt: '2026-06-01T00:00:00.000Z',
        isBankStaff: true,
        defaultOperationalRole: 'NurseInCharge',
        isDriver: true,
      },
      updaterId,
      tenantId,
    );

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: staffId },
        data: expect.objectContaining({
          profile: {
            upsert: expect.objectContaining({
              update: expect.objectContaining({
                contractType: 'Full-time',
                contractedHoursPerWeek: 37.5,
                schemeId: 'scheme-1',
                propertyId: 'prop-1',
                nmcPin: '14B0231E',
                nmcPinExpiry: new Date('2028-01-01T00:00:00.000Z'),
                nmcRevalidationDate: new Date('2029-01-01T00:00:00.000Z'),
                wtrOptOut: true,
                wtrOptOutSignedAt: new Date('2026-06-01T00:00:00.000Z'),
                isBankStaff: true,
                defaultOperationalRole: 'NurseInCharge',
                isDriver: true,
              }) as unknown,
            }) as unknown,
          },
        }) as unknown,
      }),
    );
  });

  it('clears nullable rota profile fields back to null and leaves omitted fields untouched', async () => {
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValue({
      id: staffId,
      tenantId,
      email: 'nurse@care.uk',
      roleId: 'role-nurse',
      isActive: true,
      profile: { qualifications: {} },
    } as never);
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValue({
      id: staffId,
      tenantId,
      isActive: true,
      profile: {},
    } as never);

    await service.update(
      staffId,
      {
        nmcPin: '',
        nmcPinExpiry: '',
        nmcRevalidationDate: null,
        wtrOptOutSignedAt: null,
        defaultOperationalRole: '',
        contractedHoursPerWeek: null,
      },
      updaterId,
      tenantId,
    );

    const callArg = updateSpy.mock.calls[0]?.[0] as {
      data: { profile: { upsert: { update: Record<string, unknown> } } };
    };
    const profileUpdate = callArg.data.profile.upsert.update;
    expect(profileUpdate.nmcPin).toBeNull();
    expect(profileUpdate.nmcPinExpiry).toBeNull();
    expect(profileUpdate.nmcRevalidationDate).toBeNull();
    expect(profileUpdate.wtrOptOutSignedAt).toBeNull();
    expect(profileUpdate.defaultOperationalRole).toBeNull();
    expect(profileUpdate.contractedHoursPerWeek).toBeNull();
    // Omitted fields must NOT be present in the update payload
    expect('wtrOptOut' in profileUpdate).toBe(false);
    expect('isBankStaff' in profileUpdate).toBe(false);
    expect('isDriver' in profileUpdate).toBe(false);
    expect('schemeId' in profileUpdate).toBe(false);
  });

  it('includes rightToWork.maxHoursPerWeek in findAll query for rota visa cap meters', async () => {
    const findManySpy = jest
      .spyOn(prisma.user, 'findMany')
      .mockResolvedValue([] as never);

    await service.findAll(tenantId);

    const callArg = findManySpy.mock.calls[0]?.[0] as {
      include?: { rightToWork?: { select?: Record<string, boolean> } };
    };
    expect(callArg.include?.rightToWork?.select?.maxHoursPerWeek).toBe(true);
  });
});
