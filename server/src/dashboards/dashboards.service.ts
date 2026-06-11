import { Injectable } from '@nestjs/common';

import { AlarmService } from '../alarms/alarm.service.js';
import { TelemetryService } from '../telemetry/telemetry.service.js';

@Injectable()
export class DashboardsService {
  constructor(
    private readonly telemetryService: TelemetryService,
    private readonly alarmService: AlarmService,
  ) {}

  async getProductionLineDashboard(query: Record<string, string | undefined>) {
    const runtime = await this.telemetryService.listDeviceRuntime({
      areaCode: query.areaCode,
      roomCode: query.roomCode,
      page: '1',
      pageSize: '1000',
    });
    const alarms = await this.alarmService.listAlarms({
      sourceType: 'DEVICE',
      status: 'ACTIVE',
      page: '1',
      pageSize: '1000',
    });

    const sourceCodes = new Set(
      runtime.records.map((record) => record.deviceCode ?? record.pointCode),
    );

    return {
      deviceCount: runtime.total,
      onlineDeviceCount: runtime.records.filter((record) => record.latestValue !== null).length,
      activeAlarmCount: alarms.records.filter((alarm) => sourceCodes.has(alarm.sourceObjectCode))
        .length,
    };
  }

  async getVideoDashboard() {
    const alarms = await this.alarmService.listAlarms({
      sourceType: 'VIDEO',
      status: 'ACTIVE',
      page: '1',
      pageSize: '1000',
    });

    return {
      activeAlarmCount: alarms.total,
    };
  }

  async getPersonnelDashboard() {
    const alarms = await this.alarmService.listAlarms({
      sourceType: 'PERSONNEL',
      status: 'ACTIVE',
      page: '1',
      pageSize: '1000',
    });

    return {
      activeAlarmCount: alarms.total,
    };
  }
}
