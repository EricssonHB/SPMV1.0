import { Module } from '@nestjs/common';

import { AlarmsModule } from '../alarms/alarms.module.js';
import { IntegrationModule } from '../integrations/integration.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { RuleEngineModule } from '../rule-engine/rule-engine.module.js';
import { TelemetryController } from './telemetry.controller.js';
import { TelemetryService } from './telemetry.service.js';

@Module({
  imports: [IntegrationModule, RealtimeModule, RuleEngineModule, AlarmsModule],
  controllers: [TelemetryController],
  providers: [TelemetryService],
  exports: [TelemetryService],
})
export class TelemetryModule {}
