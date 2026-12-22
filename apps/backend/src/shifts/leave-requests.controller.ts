import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateUnifiedLeaveRequestSchema,
  type CreateUnifiedLeaveRequestDTO,
  UpdateUnifiedLeaveStatusSchema,
  type UpdateUnifiedLeaveStatusDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { getTenantId, resolveBranchId } from '../common/utils/scope.util';
import { LeaveRequestService } from './services/leave-request.service';

@ApiTags('Leave Requests')
@ApiBearerAuth()
@Controller('leave-requests')
@UseGuards(JwtAuthGuard)
export class LeaveRequestsController {
  constructor(private readonly leaveService: LeaveRequestService) {}

  @Get()
  @ApiOperation({
    summary:
      'List unified leave requests (staff see own; rota managers see branch scope)',
  })
  getAll(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('staffId') staffId?: string,
  ) {
    return this.leaveService.getAll(getTenantId(req), req.user, {
      branchId: resolveBranchId(req, branchId),
      status,
      staffId,
    });
  }

  @Post()
  @ApiOperation({ summary: 'Submit a unified leave request' })
  create(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(CreateUnifiedLeaveRequestSchema))
    dto: CreateUnifiedLeaveRequestDTO,
  ) {
    return this.leaveService.create(
      getTenantId(req),
      req.user,
      dto,
      resolveBranchId(req, dto.branchId ?? undefined),
    );
  }

  @Patch(':id/status')
  @ApiOperation({
    summary:
      'Approve/decline leave (rota.manageRequests) or cancel own pending request',
  })
  updateStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateUnifiedLeaveStatusSchema))
    dto: UpdateUnifiedLeaveStatusDTO,
  ) {
    return this.leaveService.updateStatus(getTenantId(req), id, req.user, dto);
  }
}
