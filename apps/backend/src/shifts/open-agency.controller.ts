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
  CancelAgencyBookingSchema,
  type CancelAgencyBookingDTO,
  ClaimOpenShiftSchema,
  type ClaimOpenShiftDTO,
  CreateAgencyBookingSchema,
  type CreateAgencyBookingDTO,
  CreateOpenShiftOfferSchema,
  type CreateOpenShiftOfferDTO,
  ReviewOpenShiftOfferSchema,
  type ReviewOpenShiftOfferDTO,
  UpdateAgencyBookingSchema,
  type UpdateAgencyBookingDTO,
} from '@repo/schema';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { getTenantId, requireBranchId } from '../common/utils/scope.util';
import { OpenShiftService } from './services/open-shift.service';
import { AgencyBookingService } from './services/agency-booking.service';

@ApiTags('Open Shifts & Agency Bookings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('shifts')
export class OpenAgencyController {
  constructor(
    private readonly openShiftService: OpenShiftService,
    private readonly agencyService: AgencyBookingService,
  ) {}

  // --- Open Shift Offers & Internal Bank Pool ---

  @Get('open-offers')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.read')
  @ApiOperation({ summary: 'List open shift offers for a branch' })
  listOpenOffers(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
  ) {
    return this.openShiftService.listOffers(
      getTenantId(req),
      requireBranchId(req, branchId),
      status,
    );
  }

  @Get('open-offers/eligible')
  @ApiOperation({
    summary:
      'List compliance-eligible open shifts available for logged-in staff to claim',
  })
  listEligibleOpenShifts(@Req() req: AuthenticatedRequest) {
    return this.openShiftService.listEligibleOffersForUser(
      getTenantId(req),
      req.user.userId,
      req.user.branchIds,
    );
  }

  @Post('open-offers')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.write')
  @ApiOperation({
    summary: 'Broadcast an open shift slot to internal or bank pool',
  })
  createOpenOffer(
    @Body(new ZodValidationPipe(CreateOpenShiftOfferSchema))
    dto: CreateOpenShiftOfferDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.openShiftService.createOffer(
      getTenantId(req),
      requireBranchId(req, dto.branchId),
      dto,
      req.user.userId,
    );
  }

  @Post('open-offers/:id/claim')
  @ApiOperation({ summary: 'Claim an eligible open shift offer' })
  claimOpenOffer(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ClaimOpenShiftSchema))
    dto: ClaimOpenShiftDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.openShiftService.claimOffer(
      id,
      getTenantId(req),
      req.user.userId,
      dto,
    );
  }

  @Patch('open-offers/:id/review')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.manageRequests')
  @ApiOperation({ summary: 'Approve or reject a claimed open shift offer' })
  reviewOpenOffer(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ReviewOpenShiftOfferSchema))
    dto: ReviewOpenShiftOfferDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.openShiftService.reviewOffer(
      id,
      getTenantId(req),
      dto,
      req.user,
    );
  }

  @Delete('open-offers/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.write')
  @ApiOperation({ summary: 'Withdraw an open shift offer' })
  withdrawOpenOffer(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.openShiftService.withdrawOffer(
      id,
      getTenantId(req),
      req.user.userId,
    );
  }

  // --- External Agency Bookings ---

  @Get('agency-bookings/summary')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.read')
  @ApiOperation({
    summary: 'Agency spend, shift count, and hours summary for a branch',
  })
  getAgencySummary(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.agencyService.getSummary({
      tenantId: getTenantId(req),
      branchId: requireBranchId(req, branchId),
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
  }

  @Get('agency-bookings')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.read')
  @ApiOperation({ summary: 'List external agency bookings for a branch' })
  listAgencyBookings(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('status') status?: string,
  ) {
    return this.agencyService.listBookings({
      tenantId: getTenantId(req),
      branchId: requireBranchId(req, branchId),
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      status,
    });
  }

  @Post('slots/:slotId/agency-booking')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.manageAgency')
  @ApiOperation({
    summary:
      'Book an external agency worker onto a shift role slot (mandatory NMC PIN for RN)',
  })
  createAgencyBooking(
    @Param('slotId') slotId: string,
    @Body(new ZodValidationPipe(CreateAgencyBookingSchema))
    dto: CreateAgencyBookingDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.agencyService.createBooking(
      slotId,
      getTenantId(req),
      dto,
      req.user.userId,
    );
  }

  @Patch('agency-bookings/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.manageAgency')
  @ApiOperation({ summary: 'Update an external agency booking' })
  updateAgencyBooking(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateAgencyBookingSchema))
    dto: UpdateAgencyBookingDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.agencyService.updateBooking(
      id,
      getTenantId(req),
      dto,
      req.user.userId,
    );
  }

  @Post('agency-bookings/:id/cancel')
  @UseGuards(PermissionsGuard)
  @Permissions('rota.manageAgency')
  @ApiOperation({
    summary: 'Cancel an agency booking and optionally reopen the slot',
  })
  cancelAgencyBooking(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CancelAgencyBookingSchema))
    dto: CancelAgencyBookingDTO,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.agencyService.cancelBooking(
      id,
      getTenantId(req),
      dto,
      req.user.userId,
    );
  }
}
