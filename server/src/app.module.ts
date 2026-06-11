import { Module } from '@nestjs/common';

import { AuthModule } from './auth/auth.module.js';
import { AlarmsModule } from './alarms/alarms.module.js';
import { ConfigModule } from './common/config/config.module.js';
import { DashboardsModule } from './dashboards/dashboards.module.js';
import { DisposalsModule } from './disposals/disposals.module.js';
import { HazardTaskIntegrationModule } from './hazard-task-integration/hazard-task-integration.module.js';
import { HealthModule } from './health/health.module.js';
import { IntegrationModule } from './integrations/integration.module.js';
import { InspectionsModule } from './inspections/inspections.module.js';
import { LegacyCompatModule } from './legacy-compat/legacy-compat.module.js';
import { MonitoringPointsModule } from './monitoring-points/monitoring-points.module.js';
import { MonitoringTestingModule } from './monitoring-testing/monitoring-testing.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { RuleEngineModule } from './rule-engine/rule-engine.module.js';
import { TelemetryModule } from './telemetry/telemetry.module.js';

@Module({
  imports: [
    ConfigModule,
    DashboardsModule,
    HealthModule,
    AuthModule,
    AlarmsModule,
    HazardTaskIntegrationModule,
    IntegrationModule,
    InspectionsModule,
    LegacyCompatModule,
    MonitoringPointsModule,
    MonitoringTestingModule,
    DisposalsModule,
    RealtimeModule,
    RuleEngineModule,
    TelemetryModule,
  ],
})
export class AppModule {}
