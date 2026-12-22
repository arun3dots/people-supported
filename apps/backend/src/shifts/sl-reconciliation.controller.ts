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
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateCommissionedHoursBudgetSchema,
  type CreateCommissionedHoursBudgetDTO,
  SlReconciliationQuerySchema,
  type SlReconciliationQueryDTO,
  UpdateCommissionedHoursBudgetSchema,
  type UpdateCommissionedHoursBudgetDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { getTenantId, requireBranchId } from '../common/utils/scope.util';
import { SlReconciliationService } from './services/sl-reconciliation.service';

@ApiTags('Supported Living Commissioned Hours & Reconciliation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('shifts/reconciliation')
export class SlReconciliationController {
  constructor(private readonly slService: SlReconciliationService) {}

  @Get('budgets')
  @Permissions('rota.read')
  @ApiOperation({ summary: 'List commissioned hours budgets for a branch' })
  listBudgets(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('schemeId') schemeId?: string,
    @Query('residentId') residentId?: string,
  ) {
    return this.slService.listBudgets(
      getTenantId(req),
      requireBranchId(req, branchId),
      { schemeId, residentId },
    );
  }

  @Post('budgets')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Create a commissioned hours budget' })
  createBudget(
    @Body(new ZodValidationPipe(CreateCommissionedHoursBudgetSchema))
    dto: CreateCommissionedHoursBudgetDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.slService.createBudget(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      dto,
      req.user.userId,
    );
  }

  @Patch('budgets/:id')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Update a commissioned hours budget' })
  updateBudget(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateCommissionedHoursBudgetSchema))
    dto: UpdateCommissionedHoursBudgetDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.slService.updateBudget(
      id,
      getTenantId(req),
      dto,
      req.user.userId,
    );
  }

  @Delete('budgets/:id')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Soft-delete a commissioned hours budget' })
  deleteBudget(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.slService.deleteBudget(id, getTenantId(req), req.user.userId);
  }

  @Get('supported-living')
  @Permissions('rota.read')
  @ApiOperation({
    summary:
      'Compute Supported Living Commissioned vs Rostered vs Delivered hours reconciliation',
  })
  getReconciliation(
    @Query(new ZodValidationPipe(SlReconciliationQuerySchema))
    query: SlReconciliationQueryDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.slService.getReconciliation(
      getTenantId(req),
      requireBranchId(req, query.branchId),
      query,
    );
  }

  @Get('supported-living/export')
  @Permissions('rota.read')
  @ApiOperation({
    summary:
      'Stream Local Authority Supported Living reconciliation CSV export',
  })
  async exportReconciliation(
    @Query(new ZodValidationPipe(SlReconciliationQuerySchema))
    query: SlReconciliationQueryDTO,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.slService.exportReconciliationCsv(
      getTenantId(req),
      requireBranchId(req, query.branchId),
      query,
      req.user.userId,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${csv.filename}"`,
    );
    res.send(csv.content);
  }
}
