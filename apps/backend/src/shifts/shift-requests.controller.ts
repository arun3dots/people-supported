import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  UseGuards,
  Req,
  Optional,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import {
  CreateShiftRequestSchema,
  UpdateShiftRequestStatusSchema,
} from '@repo/schema';
import { ShiftRequestsService } from './shift-requests.service';
import {
  CreateShiftRequestDto,
  UpdateShiftRequestStatusDto,
} from './dto/shift-requests.dto';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import {
  getTenantId,
  requireBranchId,
  resolveBranchId,
} from '../common/utils/scope.util';
import { AccessClient } from '../auth-access/integration/access-client';
import { hasRotaPermission } from './services/rota-auth.helper';

@ApiTags('Shift Requests (Compat Adapter)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('shift-requests')
export class ShiftRequestsController {
  constructor(
    private readonly shiftRequestsService: ShiftRequestsService,
    @Optional() private readonly access?: AccessClient,
  ) {}

  @Post()
  @ApiOperation({
    summary:
      'Submit a shift request (compat adapter -> LeaveRequest / ShiftSwapRequest)',
  })
  create(
    @Body(new ZodValidationPipe(CreateShiftRequestSchema))
    createDto: CreateShiftRequestDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.shiftRequestsService.create(
      createDto,
      getTenantId(req),
      req.user,
      requireBranchId(req),
    );
  }

  @Get()
  @ApiOperation({
    summary:
      'Get shift requests (staff see own; rota managers see branch scope)',
  })
  async findAll(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
  ) {
    const canManage =
      (await hasRotaPermission(req.user, 'rota.manageRequests', this.access)) ||
      (await hasRotaPermission(req.user, 'rota.read', this.access));
    return this.shiftRequestsService.findAll(
      getTenantId(req),
      canManage ? undefined : req.user.userId,
      canManage ? resolveBranchId(req, branchId) : undefined,
    );
  }

  @Patch(':id/status')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.manageRequests')
  @ApiOperation({ summary: 'Approve or reject a shift/leave request' })
  updateStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateShiftRequestStatusSchema))
    updateDto: UpdateShiftRequestStatusDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.shiftRequestsService.updateStatus(
      id,
      updateDto,
      getTenantId(req),
      req.user,
    );
  }
}
