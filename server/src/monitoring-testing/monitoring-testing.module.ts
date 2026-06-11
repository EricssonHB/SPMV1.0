import { Module } from '@nestjs/common';

import { AlarmsModule } from '../alarms/alarms.module.js';
import { MonitoringPointsModule } from '../monitoring-points/monitoring-points.module.js';
import { RuleEngineModule } from '../rule-engine/rule-engine.module.js';
import { TelemetryModule } from '../telemetry/telemetry.module.js';
import { MonitoringTestingController } from './monitoring-testing.controller.js';
import { MonitoringTestingService } from './monitoring-testing.service.js';

@Module({
  imports: [MonitoringPointsModule, TelemetryModule, RuleEngineModule, AlarmsModule],
  controllers: [MonitoringTestingController],
  providers: [MonitoringTestingService],
  exports: [MonitoringTestingService],
})
export class MonitoringTestingModule {}
