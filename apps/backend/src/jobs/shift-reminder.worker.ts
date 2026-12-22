import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { prisma } from '@repo/db';
import { RotaReadFacade } from '../rota-read/rota-read.facade';
import { ShiftNotificationService } from '../shifts/services/shift-notification.service';

@Injectable()
export class ShiftReminderWorker implements OnModuleInit {
  private readonly logger = new Logger(ShiftReminderWorker.name);

  constructor(
    private readonly shiftNotificationService: ShiftNotificationService,
    @Optional()
    private readonly rotaRead: RotaReadFacade = new RotaReadFacade(),
  ) {}

  async onModuleInit(): Promise<void> {
    void this.runUpcomingShiftReminders();
  }

  /**
   * Evaluates upcoming published working shifts every 5 minutes and dispatches
   * a deduplicated 30-minute reminder email + in-app alert.
   */
  @Cron('*/5 * * * *')
  async runUpcomingShiftReminders(now: Date = new Date()): Promise<void> {
    try {
      const upcomingShifts = await this.rotaRead.getUpcomingReminderShifts(now);
      if (upcomingShifts.length === 0) return;

      for (const shift of upcomingShifts) {
        for (const assignment of shift.assignments) {
          if (!assignment.user?.email) continue;

          const dedupeActionUrl = `/carer/rota?shiftId=${shift.id}&reminder=30min`;

          const existingNotification = await prisma.notification.findFirst({
            where: {
              recipientId: assignment.user.id,
              actionUrl: dedupeActionUrl,
            },
            select: { id: true },
          });

          if (existingNotification) continue;

          await this.shiftNotificationService.sendUpcomingReminderNotification({
            user: assignment.user,
            shift,
            tenantName: shift.tenant?.name,
          });
        }
      }
    } catch (error: unknown) {
      this.logger.error(
        `Error executing upcoming shift reminder check: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
