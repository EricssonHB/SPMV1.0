import { Controller, Get, Query } from '@nestjs/common';

import { AlarmService } from './alarm.service.js';

@Controller('api/monitoring/alarms')
export class AlarmsController {
  constructor(private readonly alarmService: AlarmService) {}

  @Get()
  async listAlarms(@Query() query: Record<string, string | undefined>) {
    return {
      code: 200,
      message: 'success',
      data: await this.alarmService.listAlarms(query),
    };
  }
}
