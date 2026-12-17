import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { prisma } from '@repo/db';
import { ComplianceService } from './compliance.service';
import type { ActorContext } from '../common/interfaces/actor.interface';

jest.mock('@repo/db', () => ({
  prisma: {
    user: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    rightToWorkCheck: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    dbsCheck: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    staffCertification: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    healthClearance: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    immunisation: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

describe('ComplianceService tenant & S3 isolation (vuln-0025 & vuln-0030)', () => {
  const s3Service = {
    uploadFile: jest.fn(),
    getObjectMetadata: jest.fn(),
    getFileStream: jest.fn(),
  };
  const auditService = {
    emit: jest.fn(),
    emitDataAccess: jest.fn().mockResolvedValue(undefined),
  };
  const service = new ComplianceService(
    s3Service as never,
    auditService as never,
  );

  const tenantAAdmin: ActorContext = {
    tenantId: 'tenant-a',
    userId: 'admin-a',
    userEmail: 'admin@tenanta.com',
    userFullName: 'Admin A',
    roleName: 'Admin',
  };

  const tenantACarer: ActorContext = {
    tenantId: 'tenant-a',
    userId: 'carer-a',
    userEmail: 'carer@tenanta.com',
    userFullName: 'Carer A',
    roleName: 'Carer',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('blocks reading or updating compliance records for a staff member in another tenant', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(service.getRtw('staff-tenant-b', 'tenant-a')).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.getFullCompliance('staff-tenant-b', 'tenant-a'),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.upsertHealthClearance(
        'staff-tenant-b',
        { status: 'Cleared' } as never,
        tenantAAdmin,
      ),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.rightToWorkCheck.findUnique).not.toHaveBeenCalled();
    expect(prisma.healthClearance.upsert).not.toHaveBeenCalled();
  });

  it('scopes certification update and delete by userId AND user.tenantId', async () => {
    (prisma.staffCertification.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(
      service.updateCertification(
        'staff-tenant-b',
        'cert-b',
        { name: 'Tampered' },
        tenantAAdmin,
      ),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.deleteCertification('staff-tenant-b', 'cert-b', tenantAAdmin),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.staffCertification.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'cert-b',
        userId: 'staff-tenant-b',
        user: { tenantId: 'tenant-a', deletedAt: null },
      },
    });
    expect(prisma.staffCertification.update).not.toHaveBeenCalled();
    expect(prisma.staffCertification.delete).not.toHaveBeenCalled();
  });

  it('blocks Carer from streaming another staff members compliance document', async () => {
    await expect(
      service.resolveComplianceDocumentKey(
        'tenants/tenant-a/staff/other-staff/compliance/dbs/cert.pdf',
        'other-staff',
        tenantACarer,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks Admin from streaming arbitrary foreign S3 keys via compliance route', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'staff-a' });
    (prisma.rightToWorkCheck.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.dbsCheck.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.healthClearance.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.staffCertification.findMany as jest.Mock).mockResolvedValue([]);

    await expect(
      service.resolveComplianceDocumentKey(
        'tenants/tenant-b/staff/staff-b/profile-photo',
        'staff-a',
        tenantAAdmin,
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
