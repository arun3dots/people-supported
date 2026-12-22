import { Injectable, Optional } from '@nestjs/common';
import type {
  CreateShiftAssignmentDTO,
  CreateShiftScheduleDTO,
  CreateShiftTypeDTO,
  EndShiftDTO,
  StaffAllocationResponseDTO,
  StartShiftDTO,
  UpdateShiftScheduleDTO,
} from '@repo/schema';
import type { AuthenticatedUser } from '../common/interfaces/request.interface';
import { AuditService } from '../audit/audit.service';
import { RotaReadFacade } from '../rota-read/rota-read.facade';
import { ShiftCrudService } from './services/shift-crud.service';
import { ShiftSlotService } from './services/shift-slot.service';
import { ShiftTypeService } from './services/shift-type.service';
import { ShiftExecutionService } from './services/shift-execution.service';
import { ShiftQueryService } from './services/shift-query.service';
import { ShiftNotificationService } from './services/shift-notification.service';
import { StaffAllocationService } from './services/staff-allocation.service';
import { RotaPolicyService } from './services/rota-policy.service';
import { RotaComplianceService } from './services/rota-compliance.service';
import { SafeStaffingService } from './services/safe-staffing.service';
import { RotaPeriodService } from './services/rota-period.service';

function toActor(actorOrId: AuthenticatedUser | string): AuthenticatedUser {
  if (typeof actorOrId !== 'string') return actorOrId;
  return { userId: actorOrId, email: '', roleName: 'Admin' };
}

@Injectable()
export class ShiftsService {
  private readonly typeService: ShiftTypeService;
  private readonly crud: ShiftCrudService;
  private readonly slotService: ShiftSlotService;
  private readonly execution: ShiftExecutionService;
  private readonly query: ShiftQueryService;
  private readonly allocation: StaffAllocationService;

  constructor(
    private readonly auditService: AuditService,
    @Optional() private readonly notificationService?: ShiftNotificationService,
    @Optional() typeService?: ShiftTypeService,
    @Optional() crud?: ShiftCrudService,
    @Optional() slotService?: ShiftSlotService,
    @Optional() execution?: ShiftExecutionService,
    @Optional() query?: ShiftQueryService,
    @Optional() allocation?: StaffAllocationService,
    @Optional() rotaRead?: RotaReadFacade,
  ) {
    const policy = new RotaPolicyService(auditService);
    const compliance = new RotaComplianceService(policy, auditService);
    const safeStaffing = new SafeStaffingService(policy, auditService);
    const period = new RotaPeriodService(
      policy,
      safeStaffing,
      auditService,
      notificationService,
    );

    this.typeService = typeService ?? new ShiftTypeService(auditService);
    this.crud =
      crud ??
      new ShiftCrudService(
        compliance,
        period,
        auditService,
        notificationService,
      );
    this.slotService =
      slotService ??
      new ShiftSlotService(
        compliance,
        period,
        auditService,
        notificationService,
      );
    this.execution =
      execution ?? new ShiftExecutionService(auditService, policy);
    this.query = query ?? new ShiftQueryService();
    this.allocation =
      allocation ??
      new StaffAllocationService(rotaRead ?? new RotaReadFacade());
  }

  // --- Shift Types ---

  createType(
    data: CreateShiftTypeDTO,
    tenantId: string,
    branchId: string,
    userId: string,
  ): Promise<unknown> {
    return this.typeService.createType(data, tenantId, branchId, userId);
  }

  findAllTypes(tenantId: string, branchId?: string): Promise<unknown[]> {
    return this.typeService.findAllTypes(tenantId, branchId);
  }

  updateType(
    id: string,
    data: Partial<CreateShiftTypeDTO>,
    tenantId: string,
    userId: string,
    branchId?: string,
  ): Promise<unknown> {
    return this.typeService.updateType(id, data, tenantId, userId, branchId);
  }

  deleteType(
    id: string,
    tenantId: string,
    userId: string,
    branchId?: string,
  ): Promise<void> {
    return this.typeService.deleteType(id, tenantId, userId, branchId);
  }

  // --- Shifts ---

  create(
    data: CreateShiftScheduleDTO,
    tenantId: string,
    branchId: string,
    actorOrId: AuthenticatedUser | string,
  ): Promise<unknown> {
    return this.crud.create(data, tenantId, branchId, toActor(actorOrId));
  }

  findAll(
    tenantId: string,
    from?: Date,
    to?: Date,
    wingId?: string,
    branchId?: string,
    schemeId?: string,
  ): Promise<unknown[]> {
    return this.crud.findAll(tenantId, branchId, from, to, wingId, schemeId);
  }

  update(
    id: string,
    data: UpdateShiftScheduleDTO,
    tenantId: string,
    actorOrId: AuthenticatedUser | string,
    branchId?: string,
  ): Promise<unknown> {
    return this.crud.update(id, data, tenantId, toActor(actorOrId), branchId);
  }

  delete(
    id: string,
    tenantId: string,
    userId: string,
    branchId?: string,
  ): Promise<void> {
    return this.crud.delete(id, tenantId, userId, branchId);
  }

  // --- Assignments ---

  assignStaff(
    data: CreateShiftAssignmentDTO,
    tenantId: string,
    actorOrId: AuthenticatedUser | string,
  ): Promise<unknown> {
    return this.slotService.assignStaff(data, tenantId, toActor(actorOrId));
  }

  unassignStaff(id: string, tenantId: string, userId: string): Promise<void> {
    return this.slotService.unassignStaff(id, tenantId, userId);
  }

  // --- Personal Rota & Attendance ---

  findMyShifts(
    tenantId: string,
    userId: string,
    from?: Date,
    to?: Date,
  ): Promise<unknown[]> {
    return this.query.findMyShifts(tenantId, userId, from, to);
  }

  findActiveOrNextShift(
    tenantId: string,
    userId: string,
  ): Promise<{ active: unknown; next: unknown; lastCompleted?: unknown }> {
    return this.query.findActiveOrNextShift(tenantId, userId);
  }

  startShiftLog(
    shiftId: string,
    tenantId: string,
    userId: string,
    input?: string | StartShiftDTO,
  ): Promise<unknown> {
    return this.execution.startShiftLog(shiftId, tenantId, userId, input);
  }

  endShiftLog(
    shiftId: string,
    tenantId: string,
    userId: string,
    input?: EndShiftDTO | string,
    tasksCompleted?: number,
    tasksTotal?: number,
  ): Promise<unknown> {
    return this.execution.endShiftLog(
      shiftId,
      tenantId,
      userId,
      input,
      tasksCompleted,
      tasksTotal,
    );
  }

  updateHandoverNotes(
    shiftId: string,
    tenantId: string,
    userId: string,
    handoverNotes: string,
  ): Promise<unknown> {
    return this.execution.updateHandoverNotes(
      shiftId,
      tenantId,
      userId,
      handoverNotes,
    );
  }

  getShiftLogs(shiftId: string, tenantId: string): Promise<unknown[]> {
    return this.execution.getShiftLogs(shiftId, tenantId);
  }

  getShiftDetails(
    shiftId: string,
    tenantId: string,
    userId: string,
  ): Promise<unknown> {
    return this.query.getShiftDetails(shiftId, tenantId, userId);
  }

  getStaffAllocation(
    tenantId: string,
    branchId: string,
    from?: Date,
    to?: Date,
    wingId?: string,
  ): Promise<StaffAllocationResponseDTO> {
    return this.allocation.getAllocationOverview(
      tenantId,
      branchId,
      from,
      to,
      wingId,
    );
  }
}
