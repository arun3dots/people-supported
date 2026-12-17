import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Res,
  NotFoundException,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  ForbiddenException,
  BadRequestException,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { Response } from 'express';

import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { ComplianceService } from './compliance.service';
import {
  CreateRtwDto,
  CreateDbsCheckDto,
  CreateCertificationDto,
  UpdateCertificationDto,
  CreateHealthClearanceDto,
  CreateImmunisationDto,
  UpdateImmunisationDto,
} from './dto/compliance.dto';
import {
  createRtwSchema,
  createDbsCheckSchema,
  createCertificationSchema,
  updateCertificationSchema,
  createHealthClearanceSchema,
  createImmunisationSchema,
  updateImmunisationSchema,
} from '@repo/schema';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  AuthenticatedRequest,
  AuthenticatedUser,
} from '../common/interfaces/request.interface';
import { ActorContext } from '../common/interfaces/actor.interface';

@ApiTags('Staff Compliance')
@ApiBearerAuth()
@Controller('staff')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ComplianceController {
  constructor(private readonly complianceService: ComplianceService) {}

  private getTenantId(req: AuthenticatedRequest): string {
    if (!req.user.tenantId) {
      throw new ForbiddenException('Tenant ID missing');
    }
    return req.user.tenantId;
  }

  private actor(req: AuthenticatedRequest): ActorContext {
    const u: AuthenticatedUser = req.user;
    if (!u.tenantId) {
      throw new ForbiddenException('Tenant context required.');
    }
    return {
      tenantId: u.tenantId,
      userId: u.userId,
      userEmail: u.email,
      userFullName: u.fullName ?? '',
      roleName: u.roleName,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] as string,
    };
  }

  // ──────────────── RTW ────────────────

  @Put(':id/compliance/rtw')
  @Roles('Admin')
  @ApiOperation({ summary: 'Create or update RTW verification' })
  @ApiResponse({ status: 200, description: 'RTW record upserted' })
  async upsertRtw(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createRtwSchema)) dto: CreateRtwDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.upsertRtw(id, dto, this.actor(req));
  }

  @Get(':id/compliance/rtw')
  @Roles('Admin', 'Manager')
  @ApiOperation({ summary: 'Get RTW details for a staff member' })
  async getRtw(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.complianceService.getRtw(id, this.getTenantId(req));
  }

  // ──────────────── DBS ────────────────

  @Put(':id/compliance/dbs')
  @Roles('Admin')
  @ApiOperation({ summary: 'Create or update DBS check' })
  @ApiResponse({ status: 200, description: 'DBS record upserted' })
  async upsertDbs(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createDbsCheckSchema)) dto: CreateDbsCheckDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.upsertDbs(id, dto, this.actor(req));
  }

  @Get(':id/compliance/dbs')
  @Roles('Admin', 'Manager')
  @ApiOperation({ summary: 'Get DBS check details for a staff member' })
  async getDbs(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.complianceService.getDbs(id, this.getTenantId(req));
  }

  // ──────────────── Certifications ────────────────

  @Post(':id/compliance/certifications')
  @Roles('Admin')
  @ApiOperation({ summary: 'Add a certification' })
  @ApiResponse({ status: 201, description: 'Certification created' })
  async createCertification(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createCertificationSchema))
    dto: CreateCertificationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.createCertification(id, dto, this.actor(req));
  }

  @Put(':id/compliance/certifications/:certId')
  @Roles('Admin')
  @ApiOperation({ summary: 'Update a certification' })
  async updateCertification(
    @Param('id') id: string,
    @Param('certId') certId: string,
    @Body(new ZodValidationPipe(updateCertificationSchema))
    dto: UpdateCertificationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.updateCertification(
      id,
      certId,
      dto,
      this.actor(req),
    );
  }

  @Get(':id/compliance/certifications')
  @Roles('Admin', 'Manager')
  @ApiOperation({ summary: 'Get all certifications for a staff member' })
  async getCertifications(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.getCertifications(id, this.getTenantId(req));
  }

  @Delete(':id/compliance/certifications/:certId')
  @Roles('Admin')
  @ApiOperation({ summary: 'Delete a certification' })
  async deleteCertification(
    @Param('id') id: string,
    @Param('certId') certId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.deleteCertification(
      id,
      certId,
      this.actor(req),
    );
  }

  // ──────────────── Health Clearance ────────────────

  @Put(':id/compliance/health')
  @Roles('Admin')
  @ApiOperation({ summary: 'Create or update health clearance' })
  @ApiResponse({ status: 200, description: 'Health clearance upserted' })
  async upsertHealthClearance(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createHealthClearanceSchema))
    dto: CreateHealthClearanceDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.upsertHealthClearance(
      id,
      dto,
      this.actor(req),
    );
  }

  @Get(':id/compliance/health')
  @Roles('Admin', 'Manager')
  @ApiOperation({ summary: 'Get health clearance for a staff member' })
  async getHealthClearance(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.getHealthClearance(id, this.getTenantId(req));
  }

  // ──────────────── Immunisations ────────────────

  @Post(':id/compliance/immunisations')
  @Roles('Admin')
  @ApiOperation({ summary: 'Add an immunisation record' })
  @ApiResponse({ status: 201, description: 'Immunisation created' })
  async createImmunisation(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createImmunisationSchema))
    dto: CreateImmunisationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.createImmunisation(id, dto, this.actor(req));
  }

  @Put(':id/compliance/immunisations/:immId')
  @Roles('Admin')
  @ApiOperation({ summary: 'Update an immunisation record' })
  async updateImmunisation(
    @Param('id') id: string,
    @Param('immId') immId: string,
    @Body(new ZodValidationPipe(updateImmunisationSchema))
    dto: UpdateImmunisationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.updateImmunisation(
      id,
      immId,
      dto,
      this.actor(req),
    );
  }

  @Get(':id/compliance/immunisations')
  @Roles('Admin', 'Manager')
  @ApiOperation({ summary: 'Get immunisation records for a staff member' })
  async getImmunisations(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.getImmunisations(id, this.getTenantId(req));
  }

  @Delete(':id/compliance/immunisations/:immId')
  @Roles('Admin')
  @ApiOperation({ summary: 'Delete an immunisation record' })
  async deleteImmunisation(
    @Param('id') id: string,
    @Param('immId') immId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.deleteImmunisation(
      id,
      immId,
      this.actor(req),
    );
  }

  // ──────────────── Aggregated ────────────────

  @Get(':id/compliance')
  @Roles('Admin', 'Manager')
  @ApiOperation({ summary: 'Get full compliance data for a staff member' })
  async getFullCompliance(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.getFullCompliance(id, this.getTenantId(req));
  }

  // ──────────────── Reports ────────────────

  @Get('compliance-report')
  @Roles('Admin')
  @ApiOperation({
    summary: 'Get compliance report for all staff in the tenant',
  })
  async getComplianceReport(@Req() req: AuthenticatedRequest) {
    return this.complianceService.getComplianceReport(this.getTenantId(req));
  }

  // ──────────────── Document Upload ────────────────

  @Post(':id/compliance/upload')
  @Roles('Admin')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Upload a compliance document' })
  @ApiResponse({ status: 201, description: 'Document uploaded' })
  async uploadDocument(
    @Param('id') id: string,
    @Query('domain') domain: string,
    @Query('certId') certId: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    const validDomains = ['rtw', 'dbs', 'certification', 'health'];
    if (!validDomains.includes(domain)) {
      throw new BadRequestException(
        `Invalid domain. Must be one of: ${validDomains.join(', ')}`,
      );
    }

    return this.complianceService.uploadComplianceDocument(
      id,
      domain as 'rtw' | 'dbs' | 'certification' | 'health',
      file.buffer,
      file.originalname,
      file.mimetype,
      this.actor(req),
      certId || undefined,
    );
  }

  @Get(':id/compliance/signed-url')
  @Roles('Admin', 'Manager', 'Nurse', 'Carer')
  @ApiOperation({ summary: 'Get signed view URL for compliance document' })
  async getSignedUrl(
    @Param('id') id: string,
    @Query('path') filePath: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const url = await this.complianceService.getSignedDocumentUrl(
      filePath,
      id,
      this.actor(req),
    );
    return { url };
  }

  @Get(':id/compliance/document-stream')
  @Roles('Admin', 'Manager', 'Nurse', 'Carer')
  @ApiOperation({ summary: 'Stream private compliance document directly' })
  async streamDocument(
    @Param('id') id: string,
    @Query('path') filePath: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const actor = this.actor(req);
    const safeKey = await this.complianceService.resolveComplianceDocumentKey(
      filePath,
      id,
      actor,
    );

    const { exists, contentType } =
      await this.complianceService.getObjectMetadata(safeKey);
    if (!exists) {
      throw new NotFoundException('Document file not found in storage');
    }

    const lowerType = (contentType ?? '').toLowerCase();
    const isActiveContent =
      lowerType.startsWith('text/html') ||
      lowerType.startsWith('image/svg+xml') ||
      lowerType.startsWith('application/xhtml+xml') ||
      lowerType.startsWith('text/xml') ||
      lowerType.startsWith('application/xml');

    res.setHeader(
      'Content-Type',
      isActiveContent
        ? 'application/octet-stream'
        : contentType || 'application/octet-stream',
    );
    res.setHeader(
      'Content-Disposition',
      isActiveContent ? 'attachment' : 'inline',
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');

    this.complianceService.recordComplianceDocumentView(id, safeKey, actor);

    const stream = this.complianceService.getFileStream(safeKey);
    stream.on('error', (err) => {
      console.error('Error streaming document:', err);
      if (!res.headersSent) {
        res.status(500).json({ message: 'Error streaming file' });
      }
    });
    stream.pipe(res);
  }
}
