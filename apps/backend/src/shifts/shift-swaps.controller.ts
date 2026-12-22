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
  CreateShiftSwapRequestSchema,
  type CreateShiftSwapRequestDTO,
  RespondShiftSwapPeerSchema,
  type RespondShiftSwapPeerDTO,
  ReviewShiftSwapManagerSchema,
  type ReviewShiftSwapManagerDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { getTenantId, resolveBranchId } from '../common/utils/scope.util';
import { ShiftSwapService } from './services/shift-swap.service';

@ApiTags('Shift Swaps & Cover')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('shift-swaps')
export class ShiftSwapsController {
  constructor(private readonly swapService: ShiftSwapService) {}

  @Get()
  @ApiOperation({
    summary:
      'List shift swap/cover requests (staff see own; managers see branch)',
  })
  list(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
  ) {
    return this.swapService.list(getTenantId(req), req.user, {
      branchId: resolveBranchId(req, branchId),
      status,
    });
  }

  @Post()
  @ApiOperation({ summary: 'Submit a peer shift swap or cover request' })
  create(
    @Body(new ZodValidationPipe(CreateShiftSwapRequestSchema))
    dto: CreateShiftSwapRequestDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.swapService.create(getTenantId(req), req.user, dto);
  }

  @Patch(':id/peer-response')
  @ApiOperation({ summary: 'Accept or decline a peer shift swap request' })
  respondPeer(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(RespondShiftSwapPeerSchema))
    dto: RespondShiftSwapPeerDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.swapService.respondAsPeer(id, getTenantId(req), req.user, dto);
  }

  @Patch(':id/review')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.manageRequests')
  @ApiOperation({
    summary:
      'Manager approve/reject shift swap with double compliance validation and atomic slot swap',
  })
  reviewManager(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ReviewShiftSwapManagerSchema))
    dto: ReviewShiftSwapManagerDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.swapService.reviewByManager(
      id,
      getTenantId(req),
      req.user,
      dto,
    );
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel a pending shift swap/cover request' })
  cancel(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.swapService.cancel(id, getTenantId(req), req.user);
  }
}
