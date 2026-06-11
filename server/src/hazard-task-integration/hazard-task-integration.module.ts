import { Module, forwardRef } from '@nestjs/common';

import { DisposalsModule } from '../disposals/disposals.module.js';
import { HazardTaskIntegrationController } from './hazard-task-integration.controller.js';
import { HazardTaskIntegrationService } from './hazard-task-integration.service.js';
import { HazardTaskOutboxProcessor } from './hazard-task-outbox.processor.js';
import { MockHazardInspectionTaskPort } from './hazard-task-port.mock.js';

@Module({
  imports: [forwardRef(() => DisposalsModule)],
  controllers: [HazardTaskIntegrationController],
  providers: [
    HazardTaskIntegrationService,
    HazardTaskOutboxProcessor,
    MockHazardInspectionTaskPort,
  ],
  exports: [HazardTaskIntegrationService, HazardTaskOutboxProcessor],
})
export class HazardTaskIntegrationModule {}
