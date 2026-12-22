import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  CancelAgencyBookingDTO,
  CreateAgencyBookingDTO,
  UpdateAgencyBookingDTO,
} from '@repo/schema';
import {
  calculateShiftDurationBreakdown,
  isRnOperationalRole,
  isValidNmcPin,
} from '@repo/rota-engine';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { RotaPeriodService } from './rota-period.service';
import { summarizeAgencyBookings } from './agency-summary.helper';

@Injectable()
export class AgencyBookingService {
  constructor(
    private readonly periodService: RotaPeriodService,
    private readonly auditService: AuditService,
  ) {}

  async listBookings(params: {
    tenantId: string;
    branchId: string;
    from?: Date;
    to?: Date;
    status?: string;
  }) {
    return prisma.agencyBooking.findMany({
      where: {
        tenantId: params.tenantId,
        branchId: params.branchId,
        deletedAt: null,
        ...(params.status ? { status: params.status } : {}),
        ...(params.from || params.to
          ? {
              shift: {
                deletedAt: null,
                ...(params.to ? { startTime: { lte: params.to } } : {}),
                ...(params.from ? { endTime: { gte: params.from } } : {}),
              },
            }
          : { shift: { deletedAt: null } }),
      },
      include: {
        slot: true,
        shift: {
          include: {
            type: { select: { id: true, name: true } },
            wing: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createBooking(
    slotId: string,
    tenantId: string,
    dto: CreateAgencyBookingDTO,
    actorUserId: string,
  ) {
    const slot = await prisma.shiftRoleSlot.findFirst({
      where: { id: slotId, tenantId, deletedAt: null },
      include: { shift: true },
    });
    if (!slot || slot.shift.deletedAt) {
      throw new NotFoundException('Shift role slot not found');
    }
    if (slot.slotStatus === 'Cancelled' || slot.shift.status === 'Cancelled') {
      throw new BadRequestException('Cannot book agency for a cancelled slot');
    }

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      slot.branchId,
      slot.shift.startTime,
      slot.shift.endTime,
    );

    const operationalRole = dto.operationalRole || slot.operationalRole;
    const requiresNmc =
      slot.requiresNmcPin ||
      slot.isNurseInCharge ||
      isRnOperationalRole(operationalRole);
    const normalizedPin = dto.nmcPin?.trim().toUpperCase() || null;

    if (requiresNmc && !isValidNmcPin(normalizedPin)) {
      throw new BadRequestException(
        'A valid UK NMC PIN (e.g. 14B0231E) is mandatory for Registered Nurse / Nurse-in-Charge agency bookings.',
      );
    }

    const activeBooking = await prisma.agencyBooking.findFirst({
      where: { slotId: slot.id, deletedAt: null, status: { not: 'Cancelled' } },
      select: { id: true },
    });
    if (activeBooking) {
      throw new ConflictException(
        'An active agency booking already exists for this slot. Cancel it before rebooking.',
      );
    }

    const duration = calculateShiftDurationBreakdown({
      startTime: slot.shift.startTime,
      endTime: slot.shift.endTime,
      breakDurationMinutes: slot.shift.breakDurationMinutes,
      isBreakPaid: slot.shift.isBreakPaid,
      isSleepIn: slot.shift.isSleepIn || slot.shift.shiftCategory === 'SleepIn',
    });
    const computedCost =
      dto.estimatedCost ??
      (dto.hourlyRate != null
        ? Math.round(dto.hourlyRate * duration.grossHours * 100) / 100
        : null);

    const now = new Date();
    const booking = await prisma.$transaction(async (tx) => {
      await tx.shiftAssignment.updateMany({
        where: { slotId: slot.id, deletedAt: null },
        data: { deletedAt: now, deletedById: actorUserId },
      });
      await tx.openShiftOffer.updateMany({
        where: {
          slotId: slot.id,
          status: { in: ['Open', 'Claimed'] },
          deletedAt: null,
        },
        data: { status: 'Withdrawn', updatedById: actorUserId },
      });

      const created = await tx.agencyBooking.create({
        data: {
          tenantId,
          branchId: slot.branchId,
          slotId: slot.id,
          shiftId: slot.shiftId,
          agencyName: dto.agencyName.trim(),
          workerName: dto.workerName.trim(),
          workerPhone: dto.workerPhone ?? null,
          operationalRole,
          nmcPin: normalizedPin,
          dbsVerified: Boolean(dto.dbsVerified),
          rtwVerified: Boolean(dto.rtwVerified),
          complianceNotes: dto.complianceNotes ?? null,
          hourlyRate: dto.hourlyRate ?? null,
          estimatedCost: computedCost,
          bookingRef: dto.bookingRef ?? null,
          status: dto.status ?? 'Confirmed',
          createdById: actorUserId,
          updatedById: actorUserId,
        },
      });

      await tx.shiftRoleSlot.update({
        where: { id: slot.id },
        data: {
          slotStatus: 'AgencyBooked',
          assignedUserId: null,
          agencyBookingId: created.id,
          updatedById: actorUserId,
        },
      });

      return created;
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'AGENCY_BOOKING_CREATED',
      entityType: 'AgencyBooking',
      entityId: booking.id,
      entityLabel: `${booking.agencyName} - ${booking.workerName} (${booking.operationalRole})`,
      tenantId,
      userId: actorUserId,
      newValue: toJsonValue(booking) as Record<string, unknown>,
    });

    return booking;
  }

  async updateBooking(
    id: string,
    tenantId: string,
    dto: UpdateAgencyBookingDTO,
    actorUserId: string,
  ) {
    const existing = await prisma.agencyBooking.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { slot: true, shift: true },
    });
    if (!existing) throw new NotFoundException('Agency booking not found');

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      existing.branchId,
      existing.shift.startTime,
      existing.shift.endTime,
    );

    const nextRole = dto.operationalRole ?? existing.operationalRole;
    const nextPin =
      dto.nmcPin !== undefined
        ? dto.nmcPin?.trim().toUpperCase() || null
        : existing.nmcPin;
    const requiresNmc =
      existing.slot.requiresNmcPin ||
      existing.slot.isNurseInCharge ||
      isRnOperationalRole(nextRole);

    if (requiresNmc && !isValidNmcPin(nextPin)) {
      throw new BadRequestException(
        'A valid UK NMC PIN is required for RN / Nurse-in-Charge agency bookings.',
      );
    }

    const updated = await prisma.agencyBooking.update({
      where: { id },
      data: {
        ...(dto.agencyName !== undefined
          ? { agencyName: dto.agencyName.trim() }
          : {}),
        ...(dto.workerName !== undefined
          ? { workerName: dto.workerName.trim() }
          : {}),
        ...(dto.workerPhone !== undefined
          ? { workerPhone: dto.workerPhone }
          : {}),
        ...(dto.operationalRole !== undefined
          ? { operationalRole: nextRole }
          : {}),
        ...(dto.nmcPin !== undefined ? { nmcPin: nextPin } : {}),
        ...(dto.dbsVerified !== undefined
          ? { dbsVerified: dto.dbsVerified }
          : {}),
        ...(dto.rtwVerified !== undefined
          ? { rtwVerified: dto.rtwVerified }
          : {}),
        ...(dto.complianceNotes !== undefined
          ? { complianceNotes: dto.complianceNotes }
          : {}),
        ...(dto.hourlyRate !== undefined ? { hourlyRate: dto.hourlyRate } : {}),
        ...(dto.estimatedCost !== undefined
          ? { estimatedCost: dto.estimatedCost }
          : {}),
        ...(dto.bookingRef !== undefined ? { bookingRef: dto.bookingRef } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        updatedById: actorUserId,
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'AGENCY_BOOKING_UPDATED',
      entityType: 'AgencyBooking',
      entityId: id,
      tenantId,
      userId: actorUserId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  async cancelBooking(
    id: string,
    tenantId: string,
    dto: CancelAgencyBookingDTO,
    actorUserId: string,
  ) {
    const existing = await prisma.agencyBooking.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { shift: true },
    });
    if (!existing) throw new NotFoundException('Agency booking not found');

    await this.periodService.assertPeriodNotLocked(
      tenantId,
      existing.branchId,
      existing.shift.startTime,
      existing.shift.endTime,
    );

    const updated = await prisma.$transaction(async (tx) => {
      const cancelled = await tx.agencyBooking.update({
        where: { id },
        data: {
          status: 'Cancelled',
          complianceNotes: existing.complianceNotes
            ? `${existing.complianceNotes}\nCancelled: ${dto.reason.trim()}`
            : `Cancelled: ${dto.reason.trim()}`,
          updatedById: actorUserId,
        },
      });

      await tx.shiftRoleSlot.update({
        where: { id: existing.slotId },
        data: {
          agencyBookingId: null,
          slotStatus: dto.reopenSlot !== false ? 'Open' : 'Cancelled',
          updatedById: actorUserId,
        },
      });

      return cancelled;
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'AGENCY_BOOKING_CANCELLED',
      entityType: 'AgencyBooking',
      entityId: id,
      tenantId,
      userId: actorUserId,
      description: `Agency booking cancelled: ${dto.reason.trim()}`,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  async getSummary(params: {
    tenantId: string;
    branchId: string;
    from?: Date;
    to?: Date;
  }) {
    const bookings = await this.listBookings(params);
    return summarizeAgencyBookings(bookings);
  }
}
