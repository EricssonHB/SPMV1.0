import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';

import type { NormalizedTelemetry } from '../integrations/contracts/monitoring-adapter.js';
import { TelemetryService } from './telemetry.service.js';

@Controller('api/monitoring/telemetry')
export class TelemetryController {
  constructor(private readonly telemetryService: TelemetryService) {}

  @Post('ingest')
  @HttpCode(200)
  async ingest(@Body() body: { messages: NormalizedTelemetry[] }) {
    return {
      code: 200,
      message: 'success',
      data: await this.telemetryService.ingestBatch(body.messages),
    };
  }

  @Post('ingest/mock')
  @HttpCode(200)
  async ingestMock(
    @Body() body: { connectionId: string; seed?: string },
    @Query('tick') tick?: string,
  ) {
    return {
      code: 200,
      message: 'success',
      data: await this.telemetryService.ingestMockSource({
        connectionId: body.connectionId,
        seed: body.seed,
        tick: Number(tick ?? '0'),
      }),
    };
  }

  @Get('latest/:pointCode')
  async latest(@Param('pointCode') pointCode: string) {
    return {
      code: 200,
      message: 'success',
      data: await this.telemetryService.getLatestByPointCode(pointCode),
    };
  }
}
