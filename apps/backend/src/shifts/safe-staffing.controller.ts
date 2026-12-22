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
  CreateSafeStaffingRuleSchema,
  type CreateSafeStaffingRuleDTO,
  SafeStaffingGapQuerySchema,
  type SafeStaffingGapQueryDTO,
  UpdateSafeStaffingRuleSchema,
  type UpdateSafeStaffingRuleDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { getTenantId, requireBranchId } from '../common/utils/scope.util';
import { SafeStaffingService } from './services/safe-staffing.service';

@ApiTags('Rota Safe-Staffing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('shifts/safe-staffing')
export class SafeStaffingController {
  constructor(private readonly safeStaffingService: SafeStaffingService) {}

  @Get('rules')
  @Permissions('rota.read')
  @ApiOperation({ summary: 'List safe-staffing blueprints for a branch' })
  listRules(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('wingId') wingId?: string,
  ) {
    return this.safeStaffingService.listRules(
      getTenantId(req),
      requireBranchId(req, branchId),
      wingId,
    );
  }

  @Post('rules')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Create a safe-staffing rule blueprint' })
  createRule(
    @Body(new ZodValidationPipe(CreateSafeStaffingRuleSchema))
    dto: CreateSafeStaffingRuleDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.safeStaffingService.createRule(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      dto,
      req.user.userId,
    );
  }

  @Patch('rules/:id')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Update a safe-staffing rule blueprint' })
  updateRule(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateSafeStaffingRuleSchema))
    dto: UpdateSafeStaffingRuleDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.safeStaffingService.updateRule(
      id,
      getTenantId(req),
      dto,
      req.user.userId,
    );
  }

  @Delete('rules/:id')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Soft-delete a safe-staffing rule blueprint' })
  deleteRule(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.safeStaffingService.deleteRule(
      id,
      getTenantId(req),
      req.user.userId,
    );
  }

  @Get('gaps')
  @Permissions('rota.read')
  @ApiOperation({
    summary:
      'Evaluate safe-staffing gaps (24/7 RN, Nurse-in-Charge, Shift Leader, 2:1, headcount)',
  })
  getGaps(
    @Query(new ZodValidationPipe(SafeStaffingGapQuerySchema))
    query: SafeStaffingGapQueryDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.safeStaffingService.evaluateGaps(
      getTenantId(req),
      requireBranchId(req, query.branchId),
      query,
    );
  }
}
