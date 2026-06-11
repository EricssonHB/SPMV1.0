import { Injectable } from '@nestjs/common';

import { DisposalService } from '../disposals/disposal.service.js';
import { HazardTaskIntegrationService } from './hazard-task-integration.service.js';
import { MockHazardInspectionTaskPort } from './hazard-task-port.mock.js';

@Injectable()
export class HazardTaskOutboxProcessor {
  constructor(
    private readonly outboxService: HazardTaskIntegrationService,
    private readonly disposalService: DisposalService,
    private readonly port: MockHazardInspectionTaskPort,
  ) {}

  async processNextPending() {
    const next = await this.outboxService.findNextPending();
    if (!next) {
      return {
        processed: false,
      };
    }

    try {
      await this.outboxService.updateRecord(next.id, (record) => {
        record.status = 'PROCESSING';
      });

      const createdTask = await this.port.createTask({
        disposalRecordId: String(next.payload.disposalRecordId),
        alarmId: String(next.payload.alarmId),
        simulateFailure: Boolean(next.payload.simulateFailure),
      });

      await this.outboxService.updateRecord(next.id, (record) => {
        record.status = 'SUCCEEDED';
        record.attempts += 1;
        record.lastError = null;
      });

      if (this.disposalService) {
        await this.disposalService.updateDisposalResult(String(next.payload.disposalRecordId), {
          status: 'COMPLETED',
          hazardTaskId: createdTask.taskId,
          hazardTaskCode: createdTask.taskCode,
          hazardTaskUrl: createdTask.taskUrl,
        });
      }

      return {
        processed: true,
        status: 'SUCCEEDED',
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const failed = await this.outboxService.updateRecord(next.id, (record) => {
        record.attempts += 1;
        record.lastError = message;
        record.status = record.attempts >= record.maxAttempts ? 'DEAD_LETTER' : 'FAILED';
        record.nextAttemptAt = new Date(Date.now() + 60_000).toISOString();
      });

      return {
        processed: true,
        status: failed.status,
      };
    }
  }
}
