import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { prisma } from '@repo/db';
import type { CreateShiftTypeDTO } from '@repo/schema';
import { AuditService } from '../../audit/audit.service';
import { toJsonValue } from '../../common/utils/json.util';

@Injectable()
export class ShiftTypeService {
  constructor(private readonly auditService: AuditService) {}

  async createType(
    data: CreateShiftTypeDTO,
    tenantId: string,
    branchId: string,
    userId: string,
  ) {
    const shiftType = await prisma.shiftType.create({
      data: {
        name: data.name.trim(),
        startTime: data.startTime,
        endTime: data.endTime,
        color: data.color ?? null,
        tenantId,
        branchId,
      },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'CREATE',
      entityType: 'ShiftType',
      entityId: shiftType.id,
      entityLabel: shiftType.name,
      tenantId,
      userId,
      newValue: toJsonValue(shiftType) as Record<string, unknown>,
    });

    return shiftType;
  }

  async findAllTypes(tenantId: string, branchId?: string) {
    return prisma.shiftType.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(branchId ? { branchId } : {}),
      },
      orderBy: { name: 'asc' },
    });
  }

  async updateType(
    id: string,
    data: Partial<CreateShiftTypeDTO>,
    tenantId: string,
    userId: string,
    branchId?: string,
  ) {
    const existing = await prisma.shiftType.findFirst({
      where: {
        id,
        tenantId,
        deletedAt: null,
        ...(branchId ? { branchId } : {}),
      },
    });
    if (!existing) {
      throw new NotFoundException('Shift type not found');
    }

    const updated = await prisma.shiftType.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.startTime !== undefined ? { startTime: data.startTime } : {}),
        ...(data.endTime !== undefined ? { endTime: data.endTime } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
      },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'UPDATE',
      entityType: 'ShiftType',
      entityId: id,
      entityLabel: updated.name,
      tenantId,
      userId,
      oldValue: toJsonValue(existing) as Record<string, unknown>,
      newValue: toJsonValue(updated) as Record<string, unknown>,
    });

    return updated;
  }

  async deleteType(
    id: string,
    tenantId: string,
    userId: string,
    branchId?: string,
  ): Promise<void> {
    const activeShifts = await prisma.shift.findMany({
      where: {
        typeId: id,
        tenantId,
        deletedAt: null,
        status: { not: 'Cancelled' },
      },
      select: { id: true },
      take: 1,
    });
    if (activeShifts.length > 0) {
      throw new BadRequestException(
        'Cannot delete shift type while active shifts reference it.',
      );
    }

    const result = await prisma.shiftType.updateMany({
      where: {
        id,
        tenantId,
        deletedAt: null,
        ...(branchId ? { branchId } : {}),
      },
      data: { deletedAt: new Date(), deletedById: userId },
    });
    if (result.count === 0) {
      throw new NotFoundException('Shift type not found');
    }

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'DELETE',
      entityType: 'ShiftType',
      entityId: id,
      tenantId,
      userId,
    });
  }
}
