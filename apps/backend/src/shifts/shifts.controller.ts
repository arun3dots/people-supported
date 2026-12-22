import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import {
  CreateShiftAssignmentSchema,
  type CreateShiftAssignmentDTO,
  CreateShiftScheduleSchema,
  type CreateShiftScheduleDTO,
  UpdateShiftScheduleSchema,
  type UpdateShiftScheduleDTO,
  StartShiftSchema,
  type StartShiftDTO,
  EndShiftSchema,
  type EndShiftDTO,
  UpdateHandoverNotesSchema,
  type UpdateHandoverNotesDTO,
} from '@repo/schema';
import { ShiftsService } from './shifts.service';
import { AuditService } from '../audit/audit.service';
import { exportShiftDetailPdf } from './services/shift-pdf.util';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import {
  getTenantId,
  requireBranchId,
  resolveBranchId,
} from '../common/utils/scope.util';

@ApiTags('Shifts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('shifts')
export class ShiftsController {
  constructor(
    private readonly shiftsService: ShiftsService,
    private readonly auditService: AuditService,
  ) {}

  // --- Static Self-Service & Manager Read Routes (registered before :id) ---

  @Get('my')
  @ApiOperation({
    summary: 'Get published assigned shifts for logged-in staff',
  })
  findMyShifts(
    @Req() req: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.shiftsService.findMyShifts(
      getTenantId(req),
      req.user.userId,
      from ? new Date(from) : undefined,
      to ? new Date(to) : undefined,
    );
  }

  @Get('active')
  @ApiOperation({
    summary: 'Get current, next, and lastCompleted shift for logged-in staff',
  })
  findActiveShift(@Req() req: AuthenticatedRequest) {
    return this.shiftsService.findActiveOrNextShift(
      getTenantId(req),
      req.user.userId,
    );
  }

  @Get('staff-allocation')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.read')
  @ApiOperation({
    summary:
      'Get branch-scoped staff allocation overview, waking/sleep-in workload, and coverage',
  })
  getStaffAllocation(
    @Req() req: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('wingId') wingId?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.shiftsService.getStaffAllocation(
      getTenantId(req),
      requireBranchId(req, branchId),
      from ? new Date(from) : undefined,
      to ? new Date(to) : undefined,
      wingId,
    );
  }

  // --- Legacy Assignments Compatibility ---

  @Post('assignments')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.write')
  @ApiOperation({
    summary: 'Assign staff to a shift (synced with ShiftRoleSlot)',
  })
  assignStaff(
    @Body(new ZodValidationPipe(CreateShiftAssignmentSchema))
    dto: CreateShiftAssignmentDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.shiftsService.assignStaff(dto, getTenantId(req), req.user);
  }

  @Delete('assignments/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.write')
  @ApiOperation({
    summary: 'Unassign staff from a shift (soft-delete & reopen slot)',
  })
  unassignStaff(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.unassignStaff(
      id,
      getTenantId(req),
      req.user.userId,
    );
  }

  // --- Core Shift CRUD ---

  @Post()
  @UseGuards(PermissionsGuard)
  @Permissions('rota.write')
  @ApiOperation({
    summary: 'Create a new shift (single, multi-slot, or repeating)',
  })
  create(
    @Body(new ZodValidationPipe(CreateShiftScheduleSchema))
    dto: CreateShiftScheduleDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.shiftsService.create(
      dto,
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      req.user,
    );
  }

  @Get()
  @UseGuards(PermissionsGuard)
  @Permissions('rota.read')
  @ApiOperation({
    summary: 'Find shifts overlapping [from, to] scoped to branch',
  })
  findAll(
    @Req() req: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('wingId') wingId?: string,
    @Query('branchId') branchId?: string,
    @Query('schemeId') schemeId?: string,
  ) {
    return this.shiftsService.findAll(
      getTenantId(req),
      from ? new Date(from) : undefined,
      to ? new Date(to) : undefined,
      wingId,
      requireBranchId(req, branchId),
      schemeId,
    );
  }

  @Patch(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.write')
  @ApiOperation({ summary: 'Update a shift' })
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateShiftScheduleSchema))
    dto: UpdateShiftScheduleDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.shiftsService.update(
      id,
      dto,
      getTenantId(req),
      req.user,
      resolveBranchId(req, dto.branchId),
    );
  }

  @Delete(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.delete')
  @ApiOperation({
    summary: 'Soft-delete a shift cascading to slots and assignments',
  })
  delete(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.delete(
      id,
      getTenantId(req),
      req.user.userId,
      resolveBranchId(req),
    );
  }

  // --- Mobile-v1 Compatible Shift Execution & Details ---

  @Post(':id/start')
  @ApiOperation({ summary: 'Clock in to an assigned published shift' })
  startShift(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(StartShiftSchema)) body: StartShiftDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.shiftsService.startShiftLog(
      id,
      getTenantId(req),
      req.user.userId,
      body,
    );
  }

  @Post(':id/end')
  @ApiOperation({ summary: 'Clock out of an active shift and record handover' })
  endShift(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(EndShiftSchema)) body: EndShiftDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.shiftsService.endShiftLog(
      id,
      getTenantId(req),
      req.user.userId,
      body,
    );
  }

  @Patch(':id/handover-notes')
  @ApiOperation({
    summary: 'Update running handover notes during active shift',
  })
  updateHandoverNotes(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateHandoverNotesSchema))
    body: UpdateHandoverNotesDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.shiftsService.updateHandoverNotes(
      id,
      getTenantId(req),
      req.user.userId,
      body.handoverNotes,
    );
  }

  @Get(':id/details')
  @ApiOperation({
    summary: 'Get comprehensive shift details for mobile drawer',
  })
  getShiftDetails(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.getShiftDetails(
      id,
      getTenantId(req),
      req.user.userId,
    );
  }

  @Get(':id/logs')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.read')
  @ApiOperation({ summary: 'Get shift activity logs for a specific shift' })
  getShiftLogs(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.getShiftLogs(id, getTenantId(req));
  }

  @Get(':id/pdf')
  @ApiOperation({ summary: 'Export shift details report as PDF' })
  async exportShiftPdf(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    await exportShiftDetailPdf(
      id,
      getTenantId(req),
      req.user.userId,
      req.user.fullName || req.user.email || 'Authorized User',
      this.auditService,
      res,
    );
  }
}
