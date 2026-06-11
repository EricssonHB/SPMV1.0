import { Module, forwardRef } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AlarmsModule } from '../alarms/alarms.module.js';
import { HazardTaskIntegrationModule } from '../hazard-task-integration/hazard-task-integration.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { DisposalService } from './disposal.service.js';
import { DisposalsController } from './disposals.controller.js';
import { DisposalsRolesGuard } from './disposals.roles.guard.js';

@Module({
  imports: [RealtimeModule, AlarmsModule, forwardRef(() => HazardTaskIntegrationModule)],
  controllers: [DisposalsController],
  providers: [DisposalService, DisposalsRolesGuard, Reflector],
  exports: [DisposalService],
})
export class DisposalsModule {}
