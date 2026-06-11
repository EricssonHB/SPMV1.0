import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';

import { InspectionService } from './inspection.service.js';

@Controller('api/monitoring/inspection-tasks')
export class InspectionsController {
  constructor(private readonly inspectionService: InspectionService) {}

  @Get()
  async listTasks(@Query() query: Record<string, string | undefined>) {
    return {
      code: 200,
      message: 'success',
      data: await this.inspectionService.listTasks({
        areaCode: query.areaCode,
        status: query.status as 'ACTIVE' | 'INACTIVE' | undefined,
      }),
    };
  }

  @Post('run-due')
  @HttpCode(200)
  async runDue(@Query('now') now?: string) {
    return {
      code: 200,
      message: 'success',
      data: await this.inspectionService.runDue(now ?? new Date().toISOString()),
    };
  }

  @Post(':taskId/run')
  @HttpCode(200)
  async runTask(@Param('taskId') taskId: string, @Query('now') now?: string) {
    return {
      code: 200,
      message: 'success',
      data: await this.inspectionService.runTask(taskId, {
        now: now ?? new Date().toISOString(),
        triggerType: 'MANUAL',
      }),
    };
  }

  @Get(':taskId/executions')
  async listExecutions(@Param('taskId') taskId: string) {
    return {
      code: 200,
      message: 'success',
      data: await this.inspectionService.listExecutions(taskId),
    };
  }
}
