import { Controller, Get, Query } from '@nestjs/common';

import { TelemetryService } from '../telemetry/telemetry.service.js';
import { DashboardsService } from './dashboards.service.js';

@Controller('api/monitoring')
export class DashboardsController {
  constructor(
    private readonly telemetryService: TelemetryService,
    private readonly dashboardsService: DashboardsService,
  ) {}

  @Get('device-runtime')
  async listDeviceRuntime(@Query() query: Record<string, string | undefined>) {
    return {
      code: 200,
      message: 'success',
      data: await this.telemetryService.listDeviceRuntime(query),
    };
  }

  @Get('dashboards/production-line')
  async productionLine(@Query() query: Record<string, string | undefined>) {
    return {
      code: 200,
      message: 'success',
      data: await this.dashboardsService.getProductionLineDashboard(query),
    };
  }

  @Get('dashboards/video')
  async video() {
    return {
      code: 200,
      message: 'success',
      data: await this.dashboardsService.getVideoDashboard(),
    };
  }

  @Get('dashboards/personnel')
  async personnel() {
    return {
      code: 200,
      message: 'success',
      data: await this.dashboardsService.getPersonnelDashboard(),
    };
  }
}
