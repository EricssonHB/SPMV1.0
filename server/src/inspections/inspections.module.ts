import { Module } from '@nestjs/common';

import { AlarmsModule } from '../alarms/alarms.module.js';
import { InspectionService } from './inspection.service.js';
import { InspectionsController } from './inspections.controller.js';

@Module({
  imports: [AlarmsModule],
  controllers: [InspectionsController],
  providers: [InspectionService],
  exports: [InspectionService],
})
export class InspectionsModule {}
