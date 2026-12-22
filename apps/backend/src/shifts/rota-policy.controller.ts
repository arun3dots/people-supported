import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  BranchCareSettingSchema,
  type BranchCareSettingDTO,
  UpdateBranchRotaPolicySchema,
  type UpdateBranchRotaPolicyDTO,
  WingCareSettingOverrideSchema,
  type WingCareSettingOverrideDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { getTenantId, requireBranchId } from '../common/utils/scope.util';
import { RotaPolicyService } from './services/rota-policy.service';

@ApiTags('Rota Policy & Settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('shifts/policy')
export class RotaPolicyController {
  constructor(private readonly rotaPolicyService: RotaPolicyService) {}

  @Get()
  @Permissions('rota.read')
  @ApiOperation({
    summary:
      'Get effective care setting, terminology, roles, and branch rota policy',
  })
  getPolicy(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
  ) {
    return this.rotaPolicyService.getPolicyForBranch(
      getTenantId(req),
      requireBranchId(req, branchId),
    );
  }

  @Patch()
  @Permissions('rota.managePolicy')
  @ApiOperation({
    summary: 'Update branch rota policy & 3-tier compliance overrides',
  })
  updatePolicy(
    @Body(new ZodValidationPipe(UpdateBranchRotaPolicySchema))
    dto: UpdateBranchRotaPolicyDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rotaPolicyService.updatePolicy(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      dto,
      req.user.userId,
    );
  }

  @Patch('branch-setting')
  @Permissions('rota.managePolicy')
  @ApiOperation({
    summary: 'Update branch care setting and geofence coordinates',
  })
  updateBranchCareSetting(
    @Body(new ZodValidationPipe(BranchCareSettingSchema))
    dto: BranchCareSettingDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rotaPolicyService.updateBranchCareSetting(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      dto,
      req.user.userId,
    );
  }

  @Patch('wings/:id/setting')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Update wing care setting override and geofence' })
  updateWingCareSetting(
    @Param('id') wingId: string,
    @Body(new ZodValidationPipe(WingCareSettingOverrideSchema))
    dto: WingCareSettingOverrideDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rotaPolicyService.updateWingCareSetting(
      getTenantId(req),
      wingId,
      dto,
      req.user.userId,
    );
  }
}
