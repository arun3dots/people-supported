import {
  Body,
  Controller,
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
  AttendanceAdjustmentSchema,
  type AttendanceAdjustmentDTO,
  ShiftHandoverCreateSchema,
  type ShiftHandoverCreateDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { getTenantId, requireBranchId } from '../common/utils/scope.util';
import { ShiftAttendanceService } from './services/shift-attendance.service';

@ApiTags('Shift Attendance & Handovers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('shifts')
export class ShiftAttendanceController {
  constructor(private readonly attendanceService: ShiftAttendanceService) {}

  @Get('attendance')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.read')
  @ApiOperation({
    summary:
      'List staff shift attendance logs with effective hours & disturbed sleep-in',
  })
  listAttendance(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('userId') userId?: string,
    @Query('attendanceStatus') attendanceStatus?: string,
  ) {
    return this.attendanceService.listAttendanceLogs({
      tenantId: getTenantId(req),
      branchId: requireBranchId(req, branchId),
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      userId,
      attendanceStatus,
    });
  }

  @Patch('attendance/:logId')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.write')
  @ApiOperation({
    summary:
      'Persist audited manager adjustment to a staff shift attendance log',
  })
  adjustAttendance(
    @Param('logId') logId: string,
    @Body(new ZodValidationPipe(AttendanceAdjustmentSchema))
    dto: AttendanceAdjustmentDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.attendanceService.adjustAttendanceLog(
      logId,
      dto,
      getTenantId(req),
      req.user.userId,
    );
  }

  @Get(':id/handovers')
  @ApiOperation({
    summary: 'List all multi-record clinical handovers for a shift',
  })
  listHandovers(
    @Param('id') shiftId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.attendanceService.listShiftHandovers(
      shiftId,
      getTenantId(req),
      req.user,
    );
  }

  @Post(':id/handovers')
  @ApiOperation({
    summary: 'Create a clinical/shift handover entry for a shift',
  })
  createHandover(
    @Param('id') shiftId: string,
    @Body(new ZodValidationPipe(ShiftHandoverCreateSchema))
    dto: ShiftHandoverCreateDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.attendanceService.createShiftHandover(
      shiftId,
      dto,
      getTenantId(req),
      req.user,
    );
  }
}
