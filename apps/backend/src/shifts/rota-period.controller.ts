import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  LockRotaPeriodSchema,
  type LockRotaPeriodDTO,
  PublishRotaPeriodSchema,
  type PublishRotaPeriodDTO,
  UnlockRotaPeriodSchema,
  type UnlockRotaPeriodDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { getTenantId, requireBranchId } from '../common/utils/scope.util';
import { RotaPeriodService } from './services/rota-period.service';

@ApiTags('Rota Periods')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('shifts/periods')
export class RotaPeriodController {
  constructor(private readonly periodService: RotaPeriodService) {}

  @Get()
  @Permissions('rota.read')
  @ApiOperation({ summary: 'List persisted rota periods for a branch' })
  listPeriods(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.periodService.listPeriods(
      getTenantId(req),
      requireBranchId(req, branchId),
      from,
      to,
    );
  }

  @Post('publish')
  @Permissions('rota.publish')
  @ApiOperation({
    summary:
      'Atomically publish all Draft shifts in a UK week with safe-staffing gap check',
  })
  publishPeriod(
    @Body(new ZodValidationPipe(PublishRotaPeriodSchema))
    dto: PublishRotaPeriodDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.periodService.publishPeriod(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      dto,
      req.user,
    );
  }

  @Post('lock')
  @Permissions('rota.publish')
  @ApiOperation({ summary: 'Lock a rota period to block further shift edits' })
  lockPeriod(
    @Body(new ZodValidationPipe(LockRotaPeriodSchema))
    dto: LockRotaPeriodDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.periodService.lockPeriod(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      dto,
      req.user.userId,
    );
  }

  @Post('unlock')
  @Permissions('rota.publish')
  @ApiOperation({
    summary: 'Unlock a locked rota period with an audited reason',
  })
  unlockPeriod(
    @Body(new ZodValidationPipe(UnlockRotaPeriodSchema))
    dto: UnlockRotaPeriodDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.periodService.unlockPeriod(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      dto,
      req.user.userId,
    );
  }
}
