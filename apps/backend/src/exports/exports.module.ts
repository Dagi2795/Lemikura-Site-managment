import { Module } from '@nestjs/common';
import { VisitsModule } from '../visits/visits.module';
import { ExportsController } from './exports.controller';
import { ExportsService } from './exports.service';

@Module({
  imports: [VisitsModule],
  controllers: [ExportsController],
  providers: [ExportsService],
})
export class ExportsModule {}
