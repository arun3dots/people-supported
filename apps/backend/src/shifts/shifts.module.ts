import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RotaReadModule } from '../rota-read/rota-read.module';

// Dedicated controllers registered BEFORE ShiftsController so static `/shifts/*`
// routes always resolve ahead of `/shifts/:id` wildcard routes.
import { RotaPolicyController } from './rota-policy.controller';
import { SafeStaffingController } from './safe-staffing.controller';
import { RotaPeriodController } from './rota-period.controller';
import { RotaPatternController } from './rota-pattern.controller';
import { ShiftSlotController } from './shift-slot.controller';
import { OpenAgencyController } from './open-agency.controller';
import { ShiftAttendanceController } from './shift-attendance.controller';
import { SlReconciliationController } from './sl-reconciliation.controller';
import { ShiftsController } from './shifts.controller';
import { LeaveRequestsController } from './leave-requests.controller';
import { StaffAvailabilityController } from './staff-availability.controller';
import { ShiftSwapsController } from './shift-swaps.controller';
import { ShiftRequestsController } from './shift-requests.controller';

import { RotaPolicyService } from './services/rota-policy.service';
import { RotaComplianceService } from './services/rota-compliance.service';
import { SafeStaffingService } from './services/safe-staffing.service';
import { RotaPeriodService } from './services/rota-period.service';
import { RotaPatternService } from './services/rota-pattern.service';
import { ShiftTypeService } from './services/shift-type.service';
import { ShiftCrudService } from './services/shift-crud.service';
import { ShiftSlotService } from './services/shift-slot.service';
import { ShiftExecutionService } from './services/shift-execution.service';
import { ShiftAttendanceService } from './services/shift-attendance.service';
import { ShiftQueryService } from './services/shift-query.service';
import { ShiftDetailsService } from './services/shift-details.service';
import { ShiftNotificationService } from './services/shift-notification.service';
import { StaffAllocationService } from './services/staff-allocation.service';
import { OpenShiftService } from './services/open-shift.service';
import { AgencyBookingService } from './services/agency-booking.service';
import { LeaveRequestService } from './services/leave-request.service';
import { StaffAvailabilityService } from './services/staff-availability.service';
import { ShiftSwapService } from './services/shift-swap.service';
import { SlReconciliationService } from './services/sl-reconciliation.service';
import { ShiftsService } from './shifts.service';
import { ShiftRequestsService } from './shift-requests.service';

@Module({
  imports: [AuditModule, NotificationsModule, RotaReadModule],
  controllers: [
    RotaPolicyController,
    SafeStaffingController,
    RotaPeriodController,
    RotaPatternController,
    ShiftSlotController,
    OpenAgencyController,
    ShiftAttendanceController,
    SlReconciliationController,
    ShiftsController,
    LeaveRequestsController,
    StaffAvailabilityController,
    ShiftSwapsController,
    ShiftRequestsController,
  ],
  providers: [
    RotaPolicyService,
    RotaComplianceService,
    SafeStaffingService,
    RotaPeriodService,
    RotaPatternService,
    ShiftTypeService,
    ShiftCrudService,
    ShiftSlotService,
    ShiftExecutionService,
    ShiftAttendanceService,
    ShiftQueryService,
    ShiftDetailsService,
    ShiftNotificationService,
    StaffAllocationService,
    OpenShiftService,
    AgencyBookingService,
    LeaveRequestService,
    StaffAvailabilityService,
    ShiftSwapService,
    SlReconciliationService,
    ShiftsService,
    ShiftRequestsService,
  ],
  exports: [
    ShiftsService,
    ShiftRequestsService,
    ShiftNotificationService,
    LeaveRequestService,
    RotaPolicyService,
    RotaComplianceService,
    SafeStaffingService,
    RotaPeriodService,
    RotaPatternService,
    OpenShiftService,
    AgencyBookingService,
    StaffAvailabilityService,
    ShiftSwapService,
    ShiftAttendanceService,
    SlReconciliationService,
  ],
})
export class ShiftsModule {}
