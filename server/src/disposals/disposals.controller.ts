import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';

import { DisposalService } from './disposal.service.js';
import { DisposalsHttpExceptionFilter } from './disposals-http-exception.filter.js';
import { DisposalsRolesGuard } from './disposals.roles.guard.js';
import { DisposalsRoles } from './disposals.roles.js';
import { HazardTaskIntegrationService } from '../hazard-task-integration/hazard-task-integration.service.js';

type RequestContext = {
  headers: Record<string, string | undefined>;
  ip?: string;
};

@Controller('api/monitoring/disposals')
@UseGuards(DisposalsRolesGuard)
@UseFilters(DisposalsHttpExceptionFilter)
export class DisposalsController {
  constructor(
    private readonly disposalService: DisposalService,
    private readonly hazardTaskIntegrationService: HazardTaskIntegrationService,
  ) {}

  @Post(':alarmId')
  @DisposalsRoles('SYSTEM_ADMIN', 'SAFETY_MANAGER', 'DUTY_OPERATOR')
  async disposeAlarm(
    @Param('alarmId') alarmId: string,
    @Body() body: { action: 'CREATE_HAZARD_TASK' | 'START_EMERGENCY_RESPONSE' | 'ACKNOWLEDGE_ONLY'; reason?: string },
    @Req() request: RequestContext,
  ) {
    const record = await this.disposalService.disposeAlarm(
      alarmId,
      {
        action: body.action,
        reason: body.reason,
      },
      {
        actorRef: request.headers['x-user-ref'],
        requestId: request.headers['x-request-id'],
        ipAddress: request.ip,
      },
    );

    if (record.action === 'CREATE_HAZARD_TASK') {
      await this.hazardTaskIntegrationService.createOutboxRecord({
        disposalRecordId: record.id,
        alarmId: record.alarmId,
        reason: record.reason,
      });
    }

    return {
      code: 200,
      message: 'success',
      data: record,
    };
  }

  @Get('pending')
  @DisposalsRoles('SYSTEM_ADMIN', 'SAFETY_MANAGER', 'DUTY_OPERATOR', 'VIEWER')
  async listPending() {
    return {
      code: 200,
      message: 'success',
      data: await this.disposalService.listPendingDisposals(),
    };
  }

  @Get('completed')
  @DisposalsRoles('SYSTEM_ADMIN', 'SAFETY_MANAGER', 'DUTY_OPERATOR', 'VIEWER')
  async listCompleted() {
    return {
      code: 200,
      message: 'success',
      data: await this.disposalService.listCompletedDisposals(),
    };
  }
}
