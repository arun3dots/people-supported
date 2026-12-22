import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type {
  BulkUpsertStaffAvailabilityDTO,
  CreateStaffAvailabilityDTO,
} from '@repo/schema';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';
import { AccessClient } from '../../auth-access/integration/access-client';
import { assertRotaPermission, hasRotaPermission } from './rota-auth.helper';

function validateEntry(entry: CreateStaffAvailabilityDTO): void {
  if (entry.kind === 'RecurringWeekly') {
    if (entry.dayOfWeek == null || entry.dayOfWeek < 0 || entry.dayOfWeek > 6) {
      throw new BadRequestException(
        'dayOfWeek (0-6) is required for RecurringWeekly availability.',
      );
    }
  } else if (!entry.specificDate) {
    throw new BadRequestException(
      'specificDate is required for DateOverride availability.',
    );
  }
}

@Injectable()
export class StaffAvailabilityService {
  constructor(
    private readonly auditService: AuditService,
    @Optional() private readonly access?: AccessClient,
  ) {}

  async list(
    tenantId: string,
    actor: AuthenticatedUser,
    filters?: { branchId?: string; userId?: string },
  ) {
    const canReadRota = await hasRotaPermission(
      actor,
      'rota.read',
      this.access,
    );
    const targetUserId = canReadRota ? filters?.userId : actor.userId;
    const targetBranchId = canReadRota
      ? (actor.activeBranchId ?? filters?.branchId)
      : undefined;

    return prisma.staffAvailability.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(targetUserId ? { userId: targetUserId } : {}),
        ...(targetBranchId ? { branchId: targetBranchId } : {}),
      },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: [{ kind: 'asc' }, { dayOfWeek: 'asc' }, { specificDate: 'asc' }],
    });
  }

  async create(
    tenantId: string,
    branchId: string,
    actor: AuthenticatedUser,
    dto: CreateStaffAvailabilityDTO,
  ) {
    validateEntry(dto);
    const targetUserId = dto.userId || actor.userId;
    if (targetUserId !== actor.userId) {
      await assertRotaPermission(
        actor,
        'rota.write',
        this.access,
        'Only rota managers can edit availability for other staff.',
      );
    }

    const created = await prisma.staffAvailability.create({
      data: {
        tenantId,
        branchId,
        userId: targetUserId,
        kind: dto.kind,
        dayOfWeek:
          dto.kind === 'RecurringWeekly' ? (dto.dayOfWeek ?? null) : null,
        specificDate:
          dto.kind === 'DateOverride' && dto.specificDate
            ? new Date(dto.specificDate)
            : null,
        startTime: dto.startTime ?? null,
        endTime: dto.endTime ?? null,
        preference: dto.preference,
        notes: dto.notes ?? null,
        createdById: actor.userId,
        updatedById: actor.userId,
      },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'STAFF_AVAILABILITY_CREATED',
      entityType: 'StaffAvailability',
      entityId: created.id,
      tenantId,
      userId: actor.userId,
      newValue: toJsonValue(created) as Record<string, unknown>,
    });

    return created;
  }

  async bulkUpsert(
    tenantId: string,
    branchId: string,
    actor: AuthenticatedUser,
    dto: BulkUpsertStaffAvailabilityDTO,
  ) {
    const targetUserId = dto.userId || actor.userId;
    if (targetUserId !== actor.userId) {
      await assertRotaPermission(
        actor,
        'rota.write',
        this.access,
        'Only rota managers can bulk-update availability for other staff.',
      );
    }
    for (const entry of dto.entries) {
      validateEntry(entry);
    }

    const now = new Date();
    const created = await prisma.$transaction(async (tx) => {
      await tx.staffAvailability.updateMany({
        where: { tenantId, userId: targetUserId, deletedAt: null },
        data: { deletedAt: now, deletedById: actor.userId },
      });

      const results = [];
      for (const entry of dto.entries) {
        const row = await tx.staffAvailability.create({
          data: {
            tenantId,
            branchId,
            userId: targetUserId,
            kind: entry.kind,
            dayOfWeek:
              entry.kind === 'RecurringWeekly'
                ? (entry.dayOfWeek ?? null)
                : null,
            specificDate:
              entry.kind === 'DateOverride' && entry.specificDate
                ? new Date(entry.specificDate)
                : null,
            startTime: entry.startTime ?? null,
            endTime: entry.endTime ?? null,
            preference: entry.preference,
            notes: entry.notes ?? null,
            createdById: actor.userId,
            updatedById: actor.userId,
          },
        });
        results.push(row);
      }
      return results;
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'STAFF_AVAILABILITY_BULK_UPDATED',
      entityType: 'StaffAvailability',
      entityId: targetUserId,
      tenantId,
      userId: actor.userId,
      metadata: { count: created.length },
    });

    return created;
  }

  async remove(id: string, tenantId: string, actor: AuthenticatedUser) {
    const existing = await prisma.staffAvailability.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Staff availability entry not found');
    }

    if (existing.userId !== actor.userId) {
      const canWrite = await hasRotaPermission(
        actor,
        'rota.write',
        this.access,
      );
      if (!canWrite) {
        throw new ForbiddenException(
          'You can only delete your own availability entries.',
        );
      }
    }

    await prisma.staffAvailability.update({
      where: { id },
      data: { deletedAt: new Date(), deletedById: actor.userId },
    });

    void this.auditService.emit({
      categoryType: 'STAFF_ACTIVITY',
      actionType: 'STAFF_AVAILABILITY_DELETED',
      entityType: 'StaffAvailability',
      entityId: id,
      tenantId,
      userId: actor.userId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
    });
  }
}
