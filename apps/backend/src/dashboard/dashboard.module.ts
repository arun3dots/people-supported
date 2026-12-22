import { Module } from '@nestjs/common';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { RotaReadModule } from '../rota-read/rota-read.module';

@Module({
  imports: [RotaReadModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
