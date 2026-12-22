import { Module } from '@nestjs/common';
import { DataRightsController } from './data-rights.controller';
import { DataRightsService } from './data-rights.service';
import { AuditModule } from '../audit/audit.module';
import { RotaReadModule } from '../rota-read/rota-read.module';

@Module({
  imports: [AuditModule, RotaReadModule],
  controllers: [DataRightsController],
  providers: [DataRightsService],
  exports: [DataRightsService],
})
export class DataRightsModule {}
