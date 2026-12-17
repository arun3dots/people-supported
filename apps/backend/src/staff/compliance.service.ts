import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import { S3StorageService } from '../storage/s3.service';
import {
  CreateRtwDto,
  UpdateRtwDto,
  CreateDbsCheckDto,
  UpdateDbsCheckDto,
  CreateCertificationDto,
  UpdateCertificationDto,
  CreateHealthClearanceDto,
  UpdateHealthClearanceDto,
  CreateImmunisationDto,
  UpdateImmunisationDto,
} from './dto/compliance.dto';
import { AuditService } from '../audit/audit.service';
import { ActorContext } from '../common/interfaces/actor.interface';
import { toJsonValue } from '../common/utils/json.util';
import { assertComplianceS3Key } from '../common/utils/s3-key-scope.util';

const COMPLIANCE_MANAGER_ROLES = new Set(['Admin', 'Manager', 'SuperAdmin']);

@Injectable()
export class ComplianceService {
  private readonly logger = new Logger(ComplianceService.name);

  constructor(
    private readonly s3Service: S3StorageService,
    private readonly auditService: AuditService,
  ) {}

  private async assertStaffInTenant(
    userId: string,
    tenantId: string,
  ): Promise<void> {
    const staff = await prisma.user.findFirst({
      where: { id: userId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }
  }

  private validateOptionalComplianceUrl(
    url: string | null | undefined,
    tenantId: string,
    userId: string,
  ): string | null | undefined {
    if (url === undefined || url === null || url === '') return url;
    return assertComplianceS3Key(url, tenantId, userId);
  }

  // ──────────────── RTW ────────────────

  async upsertRtw(
    userId: string,
    dto: CreateRtwDto | UpdateRtwDto,
    actor: ActorContext,
  ) {
    await this.assertStaffInTenant(userId, actor.tenantId);
    const safeDocumentUrl = this.validateOptionalComplianceUrl(
      dto.documentUrl,
      actor.tenantId,
      userId,
    );
    const existing = await this.getRtw(userId, actor.tenantId);
    // Compute follow-up date (1 month before expiry)
    let followUpDate: Date | null = null;
    if (dto.expiryDate) {
      const expiry = new Date(dto.expiryDate);
      followUpDate = new Date(expiry);
      followUpDate.setMonth(followUpDate.getMonth() - 1);
    }

    const result = await prisma.rightToWorkCheck.upsert({
      where: { userId },
      create: {
        userId,
        verificationType: dto.verificationType,
        documentType: dto.documentType,
        documentNumber: dto.documentNumber,
        issueDate: dto.issueDate ? new Date(dto.issueDate) : null,
        shareCode: dto.shareCode,
        idvtProvider: dto.idvtProvider,
        transactionRef: dto.transactionRef,
        rtwStatus: dto.rtwStatus || 'Pending',
        verificationDate: dto.verificationDate
          ? new Date(dto.verificationDate)
          : null,
        verifierName: dto.verifierName,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
        followUpDate,
        workRestrictions: dto.workRestrictions,
        documentUrl: safeDocumentUrl,
      },
      update: {
        verificationType: dto.verificationType,
        documentType: dto.documentType,
        documentNumber: dto.documentNumber,
        issueDate: dto.issueDate ? new Date(dto.issueDate) : undefined,
        shareCode: dto.shareCode,
        idvtProvider: dto.idvtProvider,
        transactionRef: dto.transactionRef,
        rtwStatus: dto.rtwStatus,
        verificationDate: dto.verificationDate
          ? new Date(dto.verificationDate)
          : undefined,
        verifierName: dto.verifierName,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined,
        followUpDate: followUpDate ?? undefined,
        workRestrictions: dto.workRestrictions,
        documentUrl: safeDocumentUrl,
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'RTW_UPDATED',
      entityType: 'RightToWorkCheck',
      entityId: userId,
      tenantId: actor.tenantId,
      userId: actor.userId,
      oldValue: existing
        ? (toJsonValue(existing) as Record<string, unknown>)
        : undefined,
      newValue: toJsonValue(result) as Record<string, unknown>,
    });

    return result;
  }

  async getRtw(userId: string, tenantId: string) {
    await this.assertStaffInTenant(userId, tenantId);
    return prisma.rightToWorkCheck.findUnique({ where: { userId } });
  }

  // ──────────────── DBS ────────────────

  async upsertDbs(
    userId: string,
    dto: CreateDbsCheckDto | UpdateDbsCheckDto,
    actor: ActorContext,
  ) {
    await this.assertStaffInTenant(userId, actor.tenantId);
    const safeDocumentUrl = this.validateOptionalComplianceUrl(
      dto.documentUrl,
      actor.tenantId,
      userId,
    );
    const existing = await this.getDbs(userId, actor.tenantId);
    const result = await prisma.dbsCheck.upsert({
      where: { userId },
      create: {
        userId,
        certificateNumber: dto.certificateNumber,
        type: dto.type,
        issueDate: dto.issueDate ? new Date(dto.issueDate) : null,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
        updateService: dto.updateService ?? false,
        status: dto.status || 'Pending',
        documentUrl: safeDocumentUrl,
      },
      update: {
        certificateNumber: dto.certificateNumber,
        type: dto.type,
        issueDate: dto.issueDate ? new Date(dto.issueDate) : undefined,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined,
        updateService: dto.updateService,
        status: dto.status,
        documentUrl: safeDocumentUrl,
      },
    });

    await prisma.user.update({
      where: { id: userId },
      data: {
        dbsExpiryDate: result.expiryDate,
        dbsNumber: result.certificateNumber,
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'DBS_UPDATED',
      entityType: 'DbsCheck',
      entityId: userId,
      tenantId: actor.tenantId,
      userId: actor.userId,
      oldValue: existing
        ? (toJsonValue(existing) as Record<string, unknown>)
        : undefined,
      newValue: toJsonValue(result) as Record<string, unknown>,
    });

    return result;
  }

  async getDbs(userId: string, tenantId: string) {
    await this.assertStaffInTenant(userId, tenantId);
    return prisma.dbsCheck.findUnique({ where: { userId } });
  }

  // ──────────────── Certifications ────────────────

  async createCertification(
    userId: string,
    dto: CreateCertificationDto,
    actor: ActorContext,
  ) {
    await this.assertStaffInTenant(userId, actor.tenantId);
    const safeCertUrl = this.validateOptionalComplianceUrl(
      dto.certificateUrl,
      actor.tenantId,
      userId,
    );
    const cert = await prisma.staffCertification.create({
      data: {
        userId,
        name: dto.name,
        skills: dto.skills || [],
        issueDate: new Date(dto.issueDate),
        expiryDate: new Date(dto.expiryDate),
        status: dto.status || 'Valid',
        certificateUrl: safeCertUrl,
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'CERTIFICATION_CREATED',
      entityType: 'StaffCertification',
      entityId: cert.id,
      tenantId: actor.tenantId,
      userId: actor.userId,
      newValue: toJsonValue(cert) as Record<string, unknown>,
    });

    return cert;
  }

  async updateCertification(
    userId: string,
    certId: string,
    dto: UpdateCertificationDto,
    actor: ActorContext,
  ) {
    const existing = await prisma.staffCertification.findFirst({
      where: {
        id: certId,
        userId,
        user: { tenantId: actor.tenantId, deletedAt: null },
      },
    });
    if (!existing) throw new NotFoundException('Certification not found');
    const safeCertUrl = this.validateOptionalComplianceUrl(
      dto.certificateUrl,
      actor.tenantId,
      userId,
    );

    const updated = await prisma.staffCertification.update({
      where: { id: certId },
      data: {
        name: dto.name,
        skills: dto.skills !== undefined ? dto.skills : undefined,
        issueDate: dto.issueDate ? new Date(dto.issueDate) : undefined,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined,
        status: dto.status,
        certificateUrl: safeCertUrl,
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'UPDATE',
      entityType: 'StaffCertification',
      entityId: certId,
      tenantId: actor.tenantId,
      userId: actor.userId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  async getCertifications(userId: string, tenantId: string) {
    await this.assertStaffInTenant(userId, tenantId);
    return prisma.staffCertification.findMany({
      where: { userId },
      orderBy: { expiryDate: 'asc' },
    });
  }

  async deleteCertification(
    userId: string,
    certId: string,
    actor: ActorContext,
  ) {
    const existing = await prisma.staffCertification.findFirst({
      where: {
        id: certId,
        userId,
        user: { tenantId: actor.tenantId, deletedAt: null },
      },
    });
    if (!existing) throw new NotFoundException('Certification not found');
    await prisma.staffCertification.delete({ where: { id: certId } });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'DELETE',
      entityType: 'StaffCertification',
      entityId: certId,
      tenantId: actor.tenantId,
      userId: actor.userId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
    });
  }

  // ──────────────── Health Clearance ────────────────

  async upsertHealthClearance(
    userId: string,
    dto: CreateHealthClearanceDto | UpdateHealthClearanceDto,
    actor: ActorContext,
  ) {
    await this.assertStaffInTenant(userId, actor.tenantId);
    const safeDocumentUrl = this.validateOptionalComplianceUrl(
      dto.documentUrl,
      actor.tenantId,
      userId,
    );
    const existing = await this.getHealthClearance(userId, actor.tenantId);
    const health = await prisma.healthClearance.upsert({
      where: { userId },
      create: {
        userId,
        clearanceDate: dto.clearanceDate ? new Date(dto.clearanceDate) : null,
        status: dto.status || 'Pending',
        notes: dto.notes,
        documentUrl: safeDocumentUrl,
      },
      update: {
        clearanceDate: dto.clearanceDate
          ? new Date(dto.clearanceDate)
          : undefined,
        status: dto.status,
        notes: dto.notes,
        documentUrl: safeDocumentUrl,
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'HEALTH_CLEARANCE_UPDATED',
      entityType: 'HealthClearance',
      entityId: userId,
      tenantId: actor.tenantId,
      userId: actor.userId,
      oldValue: existing
        ? (toJsonValue(existing) as Record<string, unknown>)
        : undefined,
      newValue: toJsonValue(health) as Record<string, unknown>,
    });

    return health;
  }

  async getHealthClearance(userId: string, tenantId: string) {
    await this.assertStaffInTenant(userId, tenantId);
    return prisma.healthClearance.findUnique({ where: { userId } });
  }

  // ──────────────── Immunisations ────────────────

  async createImmunisation(
    userId: string,
    dto: CreateImmunisationDto,
    actor: ActorContext,
  ) {
    await this.assertStaffInTenant(userId, actor.tenantId);
    try {
      this.logger.log(`Creating immunisation for user ${userId}`, { dto });
      const imm = await prisma.immunisation.create({
        data: {
          userId,
          name: dto.name,
          dateAdministered: new Date(dto.dateAdministered),
          status: dto.status || 'Up to date',
        },
      });

      void this.auditService.emit({
        categoryType: 'STAFF_ACTIVITY',
        actionType: 'IMMUNISATION_CREATED',
        entityType: 'Immunisation',
        entityId: imm.id,
        tenantId: actor.tenantId,
        userId: actor.userId,
        newValue: toJsonValue(imm) as Record<string, unknown>,
      });

      return imm;
    } catch (error) {
      const err = error as Error & { code?: string };
      this.logger.error(
        `Failed to create immunisation for user ${userId}: ${err.message}`,
        err.stack,
      );
      if (err.code === 'P2003') {
        throw new BadRequestException('Invalid staff member ID');
      }
      throw new InternalServerErrorException(
        `Failed to create immunisation: ${err.message}`,
      );
    }
  }

  async updateImmunisation(
    userId: string,
    immId: string,
    dto: UpdateImmunisationDto,
    actor: ActorContext,
  ) {
    const existing = await prisma.immunisation.findFirst({
      where: {
        id: immId,
        userId,
        user: { tenantId: actor.tenantId, deletedAt: null },
      },
    });
    if (!existing) throw new NotFoundException('Immunisation not found');

    const imm = await prisma.immunisation.update({
      where: { id: immId },
      data: {
        name: dto.name,
        dateAdministered: dto.dateAdministered
          ? new Date(dto.dateAdministered)
          : undefined,
        status: dto.status,
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'IMMUNISATION_UPDATED',
      entityType: 'Immunisation',
      entityId: immId,
      tenantId: actor.tenantId,
      userId: actor.userId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(imm) as Record<string, unknown>,
    });

    return imm;
  }

  async getImmunisations(userId: string, tenantId: string) {
    await this.assertStaffInTenant(userId, tenantId);
    return prisma.immunisation.findMany({
      where: { userId },
      orderBy: { dateAdministered: 'desc' },
    });
  }

  async deleteImmunisation(
    userId: string,
    immId: string,
    actor: ActorContext,
  ) {
    const existing = await prisma.immunisation.findFirst({
      where: {
        id: immId,
        userId,
        user: { tenantId: actor.tenantId, deletedAt: null },
      },
    });
    if (!existing) throw new NotFoundException('Immunisation not found');
    await prisma.immunisation.delete({ where: { id: immId } });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'IMMUNISATION_DELETED',
      entityType: 'Immunisation',
      entityId: immId,
      tenantId: actor.tenantId,
      userId: actor.userId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
    });
  }

  // ──────────────── Aggregated Compliance ────────────────

  async getFullCompliance(userId: string, tenantId: string) {
    await this.assertStaffInTenant(userId, tenantId);
    const [rtw, dbs, certifications, health, immunisations] = await Promise.all(
      [
        prisma.rightToWorkCheck.findUnique({ where: { userId } }),
        prisma.dbsCheck.findUnique({ where: { userId } }),
        prisma.staffCertification.findMany({
          where: { userId },
          orderBy: { expiryDate: 'asc' },
        }),
        prisma.healthClearance.findUnique({ where: { userId } }),
        prisma.immunisation.findMany({
          where: { userId },
          orderBy: { dateAdministered: 'desc' },
        }),
      ],
    );

    return { rtw, dbs, certifications, health, immunisations };
  }

  // ──────────────── Compliance Report ────────────────

  async getComplianceReport(tenantId: string) {
    // Get all staff for the tenant
    const users = await prisma.user.findMany({
      where: { tenantId, deletedAt: null },
      select: {
        id: true,
        fullName: true,
        email: true,
        rightToWork: true,
        dbsCheck: true,
        certifications: true,
        healthClearance: true,
      },
    });

    return users.map((user) => ({
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      rtwStatus: user.rightToWork?.rtwStatus || 'Not Submitted',
      rtwExpiry: user.rightToWork?.expiryDate,
      dbsStatus: user.dbsCheck?.status || 'Not Submitted',
      dbsExpiry: user.dbsCheck?.expiryDate,
      healthStatus: user.healthClearance?.status || 'Not Submitted',
      expiredCertifications: user.certifications.filter(
        (c) => c.status === 'Expired',
      ).length,
      totalCertifications: user.certifications.length,
    }));
  }

  // ──────────────── Document Upload ────────────────

  async uploadComplianceDocument(
    userId: string,
    domain: 'rtw' | 'dbs' | 'certification' | 'health',
    file: Buffer,
    fileName: string,
    contentType: string,
    actor: ActorContext,
    certId?: string,
  ) {
    await this.assertStaffInTenant(userId, actor.tenantId);
    if (domain === 'certification') {
      if (!certId) {
        throw new BadRequestException(
          'certId is required for certification uploads',
        );
      }
      const existingCert = await prisma.staffCertification.findFirst({
        where: {
          id: certId,
          userId,
          user: { tenantId: actor.tenantId, deletedAt: null },
        },
        select: { id: true },
      });
      if (!existingCert) {
        throw new NotFoundException('Certification not found');
      }
    }

    const path = `tenants/${actor.tenantId}/staff/${userId}/compliance/${domain}`;
    const result = await this.s3Service.uploadFile(
      file,
      fileName,
      contentType,
      path,
    );

    const documentUrl = result.fileUrl;

    // Update the relevant record with the document URL
    switch (domain) {
      case 'rtw':
        await prisma.rightToWorkCheck.update({
          where: { userId },
          data: { documentUrl },
        });
        break;
      case 'dbs':
        await prisma.dbsCheck.update({
          where: { userId },
          data: { documentUrl },
        });
        break;
      case 'certification':
        await prisma.staffCertification.update({
          where: { id: certId! },
          data: { certificateUrl: documentUrl },
        });
        break;
      case 'health': {
        await prisma.healthClearance.upsert({
          where: { userId },
          create: {
            userId,
            status: 'Pending',
            documentUrl,
          },
          update: {
            documentUrl,
          },
        });
        break;
      }
    }

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'COMPLIANCE_DOC_UPLOADED',
      entityType: 'ComplianceDocument',
      entityId: userId,
      tenantId: actor.tenantId,
      userId: actor.userId,
      metadata: { domain, fileName, certId },
    });

    return { documentUrl, fileUrl: result.fileUrl };
  }

  async resolveComplianceDocumentKey(
    s3FileName: string,
    staffId: string,
    actor: ActorContext,
  ): Promise<string> {
    if (!s3FileName) {
      throw new BadRequestException('Document path is required');
    }
    if (
      !COMPLIANCE_MANAGER_ROLES.has(actor.roleName ?? '') &&
      staffId !== actor.userId
    ) {
      throw new ForbiddenException(
        'You can only access your own compliance documents',
      );
    }

    await this.assertStaffInTenant(staffId, actor.tenantId);

    const [rtw, dbs, health, certs] = await Promise.all([
      prisma.rightToWorkCheck.findUnique({
        where: { userId: staffId },
        select: { documentUrl: true },
      }),
      prisma.dbsCheck.findUnique({
        where: { userId: staffId },
        select: { documentUrl: true },
      }),
      prisma.healthClearance.findUnique({
        where: { userId: staffId },
        select: { documentUrl: true },
      }),
      prisma.staffCertification.findMany({
        where: { userId: staffId },
        select: { certificateUrl: true },
      }),
    ]);

    const storedUrls: Array<string | null | undefined> = [
      rtw?.documentUrl,
      dbs?.documentUrl,
      health?.documentUrl,
      ...certs.map((c) => c.certificateUrl),
    ];

    return assertComplianceS3Key(
      s3FileName,
      actor.tenantId,
      staffId,
      storedUrls,
    );
  }

  async getSignedDocumentUrl(
    s3FileName: string,
    staffId: string,
    actor: ActorContext,
  ) {
    const safeKey = await this.resolveComplianceDocumentKey(
      s3FileName,
      staffId,
      actor,
    );
    const meta = await this.s3Service.getObjectMetadata(safeKey);
    if (!meta.exists) {
      throw new NotFoundException('Document file not found in storage');
    }
    const cleanPath = encodeURIComponent(safeKey);
    return `/api/staff/${staffId}/compliance/document-stream?path=${cleanPath}`;
  }

  getFileStream(s3FileName: string) {
    return this.s3Service.getFileStream(s3FileName);
  }

  async getObjectMetadata(s3FileName: string) {
    return this.s3Service.getObjectMetadata(s3FileName);
  }

  recordComplianceDocumentView(
    staffId: string,
    s3Key: string,
    actor: ActorContext,
  ): void {
    void this.auditService
      .emitDataAccess({
        userId: actor.userId,
        tenantId: actor.tenantId,
        actionType: 'DOCUMENT_VIEWED',
        entityType: 'Document',
        entityId: staffId,
        entityLabel: s3Key,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      })
      .catch(() => {});
  }
}
