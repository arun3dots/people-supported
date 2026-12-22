import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  BulkUpsertStaffAvailabilitySchema,
  type BulkUpsertStaffAvailabilityDTO,
  CreateStaffAvailabilitySchema,
  type CreateStaffAvailabilityDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import {
  getTenantId,
  requireBranchId,
  resolveBranchId,
} from '../common/utils/scope.util';
import { StaffAvailabilityService } from './services/staff-availability.service';

@ApiTags('Staff Availability')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('staff-availability')
export class StaffAvailabilityController {
  constructor(private readonly availabilityService: StaffAvailabilityService) {}

  @Get()
  @ApiOperation({
    summary: 'List staff availability (staff see own; managers see branch)',
  })
  list(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('userId') userId?: string,
  ) {
    return this.availabilityService.list(getTenantId(req), req.user, {
      branchId: resolveBranchId(req, branchId),
      userId,
    });
  }

  @Post()
  @ApiOperation({
    summary: 'Create a recurring or date-override availability entry',
  })
  create(
    @Body(new ZodValidationPipe(CreateStaffAvailabilitySchema))
    dto: CreateStaffAvailabilityDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.availabilityService.create(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      req.user,
      dto,
    );
  }

  @Put('bulk')
  @ApiOperation({
    summary: 'Replace availability entries for a staff member atomically',
  })
  bulkUpsert(
    @Body(new ZodValidationPipe(BulkUpsertStaffAvailabilitySchema))
    dto: BulkUpsertStaffAvailabilityDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.availabilityService.bulkUpsert(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      req.user,
      dto,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft-delete a staff availability entry' })
  remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.availabilityService.remove(id, getTenantId(req), req.user);
  }
}
