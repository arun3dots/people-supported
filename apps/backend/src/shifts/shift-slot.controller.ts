import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AssignShiftSlotSchema,
  type AssignShiftSlotDTO,
  CompliancePrecheckSchema,
  type CompliancePrecheckDTO,
  CreateShiftTypeSchema,
  type CreateShiftTypeDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import {
  getTenantId,
  requireBranchId,
  resolveBranchId,
} from '../common/utils/scope.util';
import { ShiftSlotService } from './services/shift-slot.service';
import { RotaComplianceService } from './services/rota-compliance.service';
import { ShiftTypeService } from './services/shift-type.service';

@ApiTags('Shift Types, Slots & Compliance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('shifts')
export class ShiftSlotController {
  constructor(
    private readonly slotService: ShiftSlotService,
    private readonly complianceService: RotaComplianceService,
    private readonly typeService: ShiftTypeService,
  ) {}

  // --- Shift Types ---

  @Post('types')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Create a new shift type template' })
  createType(
    @Body(new ZodValidationPipe(CreateShiftTypeSchema))
    dto: CreateShiftTypeDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.typeService.createType(
      dto,
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      req.user.userId,
    );
  }

  @Patch('types/:id')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Update a shift type template' })
  updateType(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CreateShiftTypeSchema))
    dto: CreateShiftTypeDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.typeService.updateType(
      id,
      dto,
      getTenantId(req),
      req.user.userId,
      resolveBranchId(req, dto.branchId),
    );
  }

  @Get('types')
  @Permissions('rota.read')
  @ApiOperation({ summary: 'Get shift templates scoped to branch' })
  findAllTypes(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
  ) {
    return this.typeService.findAllTypes(
      getTenantId(req),
      resolveBranchId(req, branchId),
    );
  }

  @Delete('types/:id')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Soft-delete a shift type template' })
  deleteType(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.typeService.deleteType(
      id,
      getTenantId(req),
      req.user.userId,
      resolveBranchId(req),
    );
  }

  // --- Shift Role Slots & Compliance Pre-Check ---

  @Post('slots/:slotId/assign')
  @Permissions('rota.write')
  @ApiOperation({
    summary:
      'Atomically assign a staff member to a shift role slot with 3-tier compliance enforcement',
  })
  assignSlot(
    @Param('slotId') slotId: string,
    @Body(new ZodValidationPipe(AssignShiftSlotSchema))
    dto: AssignShiftSlotDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.slotService.assignSlot(slotId, dto, getTenantId(req), req.user);
  }

  @Post('slots/:slotId/unassign')
  @Permissions('rota.write')
  @ApiOperation({
    summary: 'Unassign staff from a shift role slot and re-open it',
  })
  unassignSlot(
    @Param('slotId') slotId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.slotService.unassignSlot(
      slotId,
      getTenantId(req),
      req.user.userId,
    );
  }

  @Post('slots/:slotId/reopen')
  @Permissions('rota.write')
  @ApiOperation({
    summary:
      'Re-open a shift role slot (cancelling any active staff or agency allocation)',
  })
  reopenSlot(
    @Param('slotId') slotId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.slotService.reopenSlot(
      slotId,
      getTenantId(req),
      req.user.userId,
    );
  }

  @Post('compliance/precheck')
  @Permissions('rota.read')
  @ApiOperation({
    summary:
      'Dry-run 3-tier compliance evaluation for a candidate staff assignment',
  })
  precheckCompliance(
    @Body(new ZodValidationPipe(CompliancePrecheckSchema))
    dto: CompliancePrecheckDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.complianceService.evaluateCandidate({
      tenantId: getTenantId(req),
      branchId: requireBranchId(req, dto.branchId),
      userId: dto.userId,
      actorUserId: req.user.userId,
      slot: {
        shiftId: dto.shiftId,
        startTime: new Date(dto.startTime),
        endTime: new Date(dto.endTime),
        shiftCategory: dto.shiftCategory,
        operationalRole: dto.operationalRole,
        requiresNmcPin: dto.requiresNmcPin,
        requiresMedsCompetent: dto.requiresMedsCompetent,
        breakDurationMinutes: dto.breakDurationMinutes,
        isBreakPaid: dto.isBreakPaid,
        isSleepIn: dto.isSleepIn,
        residentIds: dto.residentIds,
      },
    });
  }
}
