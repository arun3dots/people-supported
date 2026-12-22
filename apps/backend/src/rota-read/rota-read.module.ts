import { Module } from '@nestjs/common';
import { RotaReadFacade } from './rota-read.facade';

@Module({
  providers: [RotaReadFacade],
  exports: [RotaReadFacade],
})
export class RotaReadModule {}
