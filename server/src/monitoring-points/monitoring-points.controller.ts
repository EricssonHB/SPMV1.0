import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';

import { MonitoringPointsHttpExceptionFilter } from './monitoring-points-http-exception.filter.js';
import { MonitoringPointRolesGuard } from './monitoring-points.roles.guard.js';
import { MonitoringPointRoles } from './monitoring-points.roles.js';
import { MonitoringPointsService } from './monitoring-points.service.js';

type ApiResponse<T> = {
  code: number;
  message: string;
  data: T;
};

type RequestContext = {
  headers: Record<string, string | undefined>;
  ip?: string;
};

@Controller('api/monitoring/points')
@UseGuards(MonitoringPointRolesGuard)
@UseFilters(MonitoringPointsHttpExceptionFilter)
export class MonitoringPointsController {
  constructor(private readonly monitoringPointsService: MonitoringPointsService) {}

  @Get()
  @MonitoringPointRoles(
    'SYSTEM_ADMIN',
    'INTEGRATION_ENGINEER',
    'SAFETY_MANAGER',
    'DUTY_OPERATOR',
    'VIEWER',
  )
  async listPoints(@Query() query: Record<string, string | undefined>): Promise<ApiResponse<unknown>> {
    return this.ok(await this.monitoringPointsService.listPoints(query));
  }

  @Post()
  @MonitoringPointRoles('SYSTEM_ADMIN', 'INTEGRATION_ENGINEER')
  async createPoint(
    @Body() body: Record<string, unknown>,
    @Req() request: RequestContext,
  ): Promise<ApiResponse<unknown>> {
    return this.ok(
      await this.monitoringPointsService.createPoint(
        {
          code: String(body.code ?? ''),
          name: String(body.name ?? ''),
          description: body.description ? String(body.description) : undefined,
          areaCode: body.areaCode ? String(body.areaCode) : undefined,
          deviceCode: body.deviceCode ? String(body.deviceCode) : undefined,
          roomCode: body.roomCode ? String(body.roomCode) : undefined,
          metricKey: String(body.metricKey ?? ''),
          unit: body.unit ? String(body.unit) : undefined,
          sourceAddress: String(body.sourceAddress ?? ''),
          adapterConnectionId: String(body.adapterConnectionId ?? ''),
          metadata:
            body.metadata && typeof body.metadata === 'object'
              ? (body.metadata as Record<string, unknown>)
              : undefined,
        },
        this.requestContext(request),
      ),
    );
  }

  @Put(':id')
  @MonitoringPointRoles('SYSTEM_ADMIN', 'INTEGRATION_ENGINEER')
  @HttpCode(200)
  async updatePoint(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Req() request: RequestContext,
  ): Promise<ApiResponse<unknown>> {
    return this.ok(
      await this.monitoringPointsService.updatePoint(
        id,
        {
          code: body.code ? String(body.code) : undefined,
          name: body.name ? String(body.name) : undefined,
          description: body.description ? String(body.description) : undefined,
          areaCode: body.areaCode ? String(body.areaCode) : undefined,
          deviceCode: body.deviceCode ? String(body.deviceCode) : undefined,
          roomCode: body.roomCode ? String(body.roomCode) : undefined,
          metricKey: body.metricKey ? String(body.metricKey) : undefined,
          unit: body.unit ? String(body.unit) : undefined,
          sourceAddress: body.sourceAddress ? String(body.sourceAddress) : undefined,
          adapterConnectionId: body.adapterConnectionId
            ? String(body.adapterConnectionId)
            : undefined,
          metadata:
            body.metadata && typeof body.metadata === 'object'
              ? (body.metadata as Record<string, unknown>)
              : undefined,
        },
        this.requestContext(request),
      ),
    );
  }

  @Put(':id/status')
  @MonitoringPointRoles('SYSTEM_ADMIN', 'INTEGRATION_ENGINEER')
  @HttpCode(200)
  async updatePointStatus(
    @Param('id') id: string,
    @Body() body: { enabled: boolean },
    @Req() request: RequestContext,
  ): Promise<ApiResponse<unknown>> {
    return this.ok(
      await this.monitoringPointsService.updatePointStatus(
        id,
        { enabled: Boolean(body.enabled) },
        this.requestContext(request),
      ),
    );
  }

  @Delete(':id')
  @MonitoringPointRoles('SYSTEM_ADMIN', 'INTEGRATION_ENGINEER')
  async deletePoint(
    @Param('id') id: string,
    @Req() request: RequestContext,
  ): Promise<ApiResponse<unknown>> {
    return this.ok(await this.monitoringPointsService.deletePoint(id, this.requestContext(request)));
  }

  @Get(':id/preview')
  @MonitoringPointRoles('SYSTEM_ADMIN', 'INTEGRATION_ENGINEER')
  async previewPoint(@Param('id') id: string): Promise<ApiResponse<unknown>> {
    return this.ok(await this.monitoringPointsService.previewPoint(id));
  }

  @Get('export')
  @MonitoringPointRoles('SYSTEM_ADMIN', 'INTEGRATION_ENGINEER', 'SAFETY_MANAGER', 'VIEWER')
  async exportPoints(): Promise<ApiResponse<unknown>> {
    return this.ok(await this.monitoringPointsService.exportPoints());
  }

  @Post('import')
  @MonitoringPointRoles('SYSTEM_ADMIN', 'INTEGRATION_ENGINEER')
  async importPoints(
    @Body() body: { fileName?: string },
  ): Promise<ApiResponse<unknown>> {
    return this.ok(await this.monitoringPointsService.importPoints(body));
  }

  private ok<T>(data: T): ApiResponse<T> {
    return {
      code: 200,
      message: 'success',
      data,
    };
  }

  private requestContext(request: RequestContext) {
    return {
      actorRef: request.headers['x-user-ref'],
      requestId: request.headers['x-request-id'],
      ipAddress: request.ip,
    };
  }
}
