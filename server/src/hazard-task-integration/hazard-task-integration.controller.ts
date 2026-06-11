import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';

import { HazardTaskIntegrationService } from './hazard-task-integration.service.js';
import { HazardTaskOutboxProcessor } from './hazard-task-outbox.processor.js';

@Controller('api/monitoring/integrations/outbox')
export class HazardTaskIntegrationController {
  constructor(
    private readonly processor: HazardTaskOutboxProcessor,
    private readonly hazardTaskIntegrationService: HazardTaskIntegrationService,
  ) {}

  @Get()
  async listRecords(@Query('status') status?: string) {
    return {
      code: 200,
      message: 'success',
      data: await this.hazardTaskIntegrationService.listRecords({
        status: status as 'PENDING' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'DEAD_LETTER' | undefined,
      }),
    };
  }

  @Post('process-next')
  @HttpCode(200)
  async processNext() {
    return {
      code: 200,
      message: 'success',
      data: await this.processor.processNextPending(),
    };
  }
}
