import { Module } from '@nestjs/common';

import { AlarmsModule } from '../alarms/alarms.module.js';
import { TelemetryModule } from '../telemetry/telemetry.module.js';
import { DashboardsController } from './dashboards.controller.js';
import { DashboardsService } from './dashboards.service.js';

@Module({
  imports: [TelemetryModule, AlarmsModule],
  controllers: [DashboardsController],
  providers: [DashboardsService],
})
export class DashboardsModule {}
