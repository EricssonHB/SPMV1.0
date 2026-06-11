import { Controller, Get, Param } from '@nestjs/common';

import { RealtimeService } from './realtime.service.js';

@Controller('api/monitoring/realtime/events')
export class RealtimeController {
  constructor(private readonly realtimeService: RealtimeService) {}

  @Get(':scope/:code')
  getEvents(@Param('scope') scope: string, @Param('code') code: string) {
    return {
      code: 200,
      message: 'success',
      data: this.realtimeService.readChannel(`${scope}:${code}`),
    };
  }
}
