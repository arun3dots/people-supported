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
  CreateRotaPatternSchema,
  type CreateRotaPatternDTO,
  PreviewApplyRotaPatternSchema,
  type PreviewApplyRotaPatternDTO,
  UpdateRotaPatternSchema,
  type UpdateRotaPatternDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { getTenantId, requireBranchId } from '../common/utils/scope.util';
import { RotaPatternService } from './services/rota-pattern.service';

@ApiTags('Rota Rolling Patterns')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('shifts/patterns')
export class RotaPatternController {
  constructor(private readonly patternService: RotaPatternService) {}

  @Get()
  @Permissions('rota.read')
  @ApiOperation({ summary: 'List rolling 1-4 week rota patterns for a branch' })
  listPatterns(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
  ) {
    return this.patternService.listPatterns(
      getTenantId(req),
      requireBranchId(req, branchId),
    );
  }

  @Post()
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Create a rolling 1-4 week rota pattern' })
  createPattern(
    @Body(new ZodValidationPipe(CreateRotaPatternSchema))
    dto: CreateRotaPatternDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.patternService.createPattern(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      dto,
      req.user.userId,
    );
  }

  @Patch(':id')
  @Permissions('rota.managePolicy')
  @ApiOperation({
    summary: 'Update a rolling rota pattern and its slot templates',
  })
  updatePattern(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateRotaPatternSchema))
    dto: UpdateRotaPatternDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.patternService.updatePattern(
      id,
      getTenantId(req),
      dto,
      req.user.userId,
    );
  }

  @Delete(':id')
  @Permissions('rota.managePolicy')
  @ApiOperation({ summary: 'Soft-delete a rolling rota pattern' })
  deletePattern(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.patternService.deletePattern(
      id,
      getTenantId(req),
      req.user.userId,
    );
  }

  @Post(':id/preview')
  @Permissions('rota.write')
  @ApiOperation({
    summary:
      'Dry-run preview rolling pattern expansion with compliance & duplicate check',
  })
  previewPattern(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PreviewApplyRotaPatternSchema))
    dto: PreviewApplyRotaPatternDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.patternService.previewPattern(
      id,
      getTenantId(req),
      dto,
      req.user.userId,
    );
  }

  @Post(':id/apply')
  @Permissions('rota.write')
  @ApiOperation({
    summary: 'Transactionally apply a rolling pattern across target weeks',
  })
  applyPattern(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PreviewApplyRotaPatternSchema))
    dto: PreviewApplyRotaPatternDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.patternService.applyPattern(
      id,
      getTenantId(req),
      dto,
      req.user,
    );
  }
}
