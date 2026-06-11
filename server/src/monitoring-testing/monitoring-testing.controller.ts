import { Body, Controller, Get, Post } from '@nestjs/common';

import { MonitoringTestingService } from './monitoring-testing.service.js';

type ApiResponse<T> = {
  code: number;
  message: string;
  data: T;
};

@Controller('api/monitoring/testing')
export class MonitoringTestingController {
  constructor(private readonly monitoringTestingService: MonitoringTestingService) {}

  @Post('bootstrap')
  async bootstrap(
    @Body() body: {
      deviceCodes?: string[];
      overwrite?: boolean;
      createRules?: boolean;
      seedAlarms?: boolean;
    },
  ): Promise<ApiResponse<unknown>> {
    return {
      code: 200,
      message: 'success',
      data: await this.monitoringTestingService.bootstrap({
        deviceCodes: body.deviceCodes,
        overwrite: body.overwrite,
        createRules: body.createRules,
        seedAlarms: body.seedAlarms,
      }),
    };
  }

  @Post('push-telemetry')
  async pushTelemetry(
    @Body() body: {
      deviceCode?: string;
      mode?: string;
      metrics?: Array<{
        metricType?: string;
        pointCode?: string;
        value: number | string | boolean;
        occurredAt?: string;
      }>;
    },
  ): Promise<ApiResponse<unknown>> {
    return {
      code: 200,
      message: 'success',
      data: await this.monitoringTestingService.pushTelemetry({
        deviceCode: String(body.deviceCode ?? ''),
        mode: body.mode,
        metrics: Array.isArray(body.metrics) ? body.metrics : [],
      }),
    };
  }

  @Post('push-scenario')
  async pushScenario(
    @Body() body: {
      deviceCode?: string;
      scenarioCode?: string;
    },
  ): Promise<ApiResponse<unknown>> {
    return {
      code: 200,
      message: 'success',
      data: await this.monitoringTestingService.pushScenario({
        deviceCode: String(body.deviceCode ?? ''),
        scenarioCode: String(body.scenarioCode ?? ''),
      }),
    };
  }

  @Get('devices')
  async listDevices(): Promise<ApiResponse<unknown>> {
    return {
      code: 200,
      message: 'success',
      data: await this.monitoringTestingService.listTestingDevices(),
    };
  }
}
