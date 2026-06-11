import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { AlarmService } from '../alarms/alarm.service.js';
import { MonitoringPointsService } from '../monitoring-points/monitoring-points.service.js';
import { RulesService } from '../rule-engine/rules.service.js';
import { TelemetryService } from '../telemetry/telemetry.service.js';
import type { NormalizedTelemetry } from '../integrations/contracts/monitoring-adapter.js';

type EquipmentArchiveRecord = {
  code: string;
  name: string;
  deviceType: string | null;
  modelName: string | null;
  buildingName: string | null;
  manager: string | null;
  status: string | null;
};

type MonitoringPointsDatabase = {
  adapterConnections: Array<{
    id: string;
    code: string;
    name: string;
    type: string;
    enabled: boolean;
    status: string;
  }>;
  monitoringPoints: Array<Record<string, unknown>>;
  alarmRules: Array<Record<string, unknown>>;
  auditLogs: Array<Record<string, unknown>>;
};

type MonitoringPointRecord = {
  id: string;
  code: string;
  name: string;
  deviceCode: string | null;
  metricKey: string;
  unit: string | null;
  sourceAddress: string;
  adapterConnectionId: string;
  status: string;
  enabled: boolean;
  metadata?: Record<string, unknown>;
};

const TEST_ADAPTER_CONNECTION_ID = 'adapter-mock-testing';
const DEFAULT_POINT_TEMPLATES = [
  { suffix: 'TEMP', name: '温度', metricKey: 'temperature', unit: 'C' },
  { suffix: 'PRESS', name: '压力', metricKey: 'pressure', unit: 'MPa' },
  { suffix: 'AMP', name: '电流', metricKey: 'current', unit: 'A' },
  { suffix: 'VIB', name: '振动', metricKey: 'vibration', unit: 'mm/s' },
  { suffix: 'STATUS', name: '运行状态', metricKey: 'runningStatus', unit: null },
];
const TEST_RULE_PREFIX = 'TEST-RULE';
const SCENARIOS: Record<
  string,
  {
    mode: string;
    metrics: Array<{
      metricType: string;
      value: number | string | boolean;
    }>;
  }
> = {
  'device-overheat': {
    mode: 'CRITICAL',
    metrics: [{ metricType: 'temperature', value: 120 }],
  },
  'device-normal': {
    mode: 'NORMAL',
    metrics: [
      { metricType: 'temperature', value: 70 },
      { metricType: 'pressure', value: 1.1 },
      { metricType: 'vibration', value: 4 },
    ],
  },
};

@Injectable()
export class MonitoringTestingService {
  constructor(
    private readonly monitoringPointsService: MonitoringPointsService,
    private readonly telemetryService: TelemetryService,
    private readonly rulesService: RulesService,
    private readonly alarmService: AlarmService,
  ) {
    void this.monitoringPointsService;
    void this.telemetryService;
    void this.rulesService;
    void this.alarmService;
  }

  async bootstrap(input: {
    deviceCodes?: string[];
    overwrite?: boolean;
    createRules?: boolean;
    seedAlarms?: boolean;
  }) {
    const equipmentArchive = await this.readEquipmentArchive(input.deviceCodes);
    const database = await this.readMonitoringPointsDatabase();
    this.ensureTestingAdapterConnection(database);

    let createdPointCount = 0;
    let createdRuleCount = 0;

    for (const equipment of equipmentArchive) {
      const existingPoints = database.monitoringPoints.filter(
        (point) =>
          point.deviceCode === equipment.code &&
          point.status !== 'DELETED' &&
          this.isTestingPoint(point),
      );

      if (input.overwrite) {
        database.monitoringPoints = database.monitoringPoints.filter(
          (point) =>
            !(
              point.deviceCode === equipment.code &&
              point.status !== 'DELETED' &&
              this.isTestingPoint(point)
            ),
        );
      } else if (existingPoints.length > 0) {
        continue;
      }

      const now = new Date().toISOString();
      for (const template of DEFAULT_POINT_TEMPLATES) {
        database.monitoringPoints.unshift({
          id: randomUUID(),
          code: `TEST-${equipment.code}-${template.suffix}`,
          name: `${equipment.name}${template.name}`,
          description: `${equipment.name}${template.name}测试点`,
          areaCode: null,
          deviceCode: equipment.code,
          roomCode: null,
          metricKey: template.metricKey,
          unit: template.unit,
          sourceAddress: `mock://equipment/${equipment.code}/${template.metricKey}`,
          adapterConnectionId: TEST_ADAPTER_CONNECTION_ID,
          status: 'ACTIVE',
          enabled: true,
          metadata: {
            seedSource: 'TEST',
            metricKey: template.metricKey,
          },
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        });
        createdPointCount += 1;
      }
    }

    await this.writeMonitoringPointsDatabase(database);
    if (input.createRules) {
      for (const equipment of equipmentArchive) {
        createdRuleCount += await this.ensureDefaultRulesForDevice(equipment.code);
      }
    }

    return {
      initializedDeviceCount: equipmentArchive.length,
      createdPointCount,
      createdRuleCount,
      seededTelemetryCount: 0,
      seededAlarmCount: 0,
    };
  }

  async pushTelemetry(input: {
    deviceCode: string;
    mode?: string;
    metrics: Array<{
      metricType?: string;
      pointCode?: string;
      value: number | string | boolean;
      occurredAt?: string;
    }>;
  }) {
    const points = await this.findTestingPointsByDeviceCode(input.deviceCode);
    const pointByCode = new Map(points.map((point) => [point.code, point]));
    const pointByMetricKey = new Map(points.map((point) => [point.metricKey, point]));

    const messages = input.metrics.map<NormalizedTelemetry>((metric, index) => {
      const point = metric.pointCode
        ? pointByCode.get(metric.pointCode)
        : metric.metricType
          ? pointByMetricKey.get(metric.metricType)
          : undefined;

      if (!point) {
        throw new NotFoundException(
          `Testing monitoring point not found for device ${input.deviceCode}`,
        );
      }

      const occurredAt =
        metric.occurredAt ?? new Date(Date.now() + index * 1000).toISOString();

      return {
        adapterType: 'mock',
        messageId: `testing:${input.deviceCode}:${point.code}:${occurredAt}:${randomUUID()}`,
        idempotencyKey: `testing:${input.deviceCode}:${point.code}:${occurredAt}:${randomUUID()}`,
        pointCode: point.code,
        metricKey: point.metricKey,
        occurredAt,
        quality: 'GOOD',
        sourceAddress: point.sourceAddress,
        unit: point.unit ?? undefined,
        value: metric.value,
        attributes: {
          seedSource: 'TEST',
          mode: input.mode ?? 'CUSTOM',
        },
      };
    });

    return this.telemetryService.ingestBatch(messages);
  }

  async pushScenario(input: { deviceCode: string; scenarioCode: string }) {
    const scenario = SCENARIOS[input.scenarioCode];
    if (!scenario) {
      throw new NotFoundException(`Testing scenario not found: ${input.scenarioCode}`);
    }

    return this.pushTelemetry({
      deviceCode: input.deviceCode,
      mode: scenario.mode,
      metrics: scenario.metrics,
    });
  }

  async listTestingDevices() {
    const [equipmentArchive, database, alarms] = await Promise.all([
      this.readEquipmentArchive(),
      this.readMonitoringPointsDatabase(),
      this.alarmService.listAlarms({ sourceType: 'DEVICE', page: '1', pageSize: '1000' }),
    ]);

    return equipmentArchive.map((equipment) => {
      const points = (database.monitoringPoints as MonitoringPointRecord[]).filter(
        (point) =>
          point.deviceCode === equipment.code &&
          point.enabled &&
          point.status !== 'DELETED' &&
          this.isTestingPoint(point as unknown as Record<string, unknown>),
      );
      const activeAlarmCount = alarms.records.filter(
        (alarm) => alarm.sourceObjectCode === equipment.code && alarm.status === 'ACTIVE',
      ).length;

      return {
        deviceCode: equipment.code,
        deviceName: equipment.name,
        deviceType: equipment.deviceType,
        modelName: equipment.modelName,
        buildingName: equipment.buildingName,
        manager: equipment.manager,
        deviceArchiveStatus: equipment.status,
        initialized: points.length > 0,
        pointCount: points.length,
        activeAlarmCount,
      };
    });
  }

  private isTestingPoint(point: Record<string, unknown>) {
    const metadata = point.metadata;
    if (!metadata || typeof metadata !== 'object') {
      return false;
    }
    return (metadata as Record<string, unknown>).seedSource === 'TEST';
  }

  private async ensureDefaultRulesForDevice(deviceCode: string) {
    const points = await this.findTestingPointsByDeviceCode(deviceCode);
    const pointByMetricKey = new Map(points.map((point) => [point.metricKey, point]));
    const rules = await this.rulesService.listRules({ page: '1', pageSize: '1000' });
    const existingCodes = new Set(rules.records.map((rule) => rule.code));
    let createdRuleCount = 0;

    const temperaturePoint = pointByMetricKey.get('temperature');
    if (temperaturePoint) {
      const code = `${TEST_RULE_PREFIX}-${deviceCode}-TEMP-HIGH`;
      if (!existingCodes.has(code)) {
        const rule = await this.rulesService.createRule(
          {
            code,
            name: `${deviceCode} temperature high`,
            sourceType: 'DEVICE',
            severity: 'HIGH',
            monitoringPointIds: [temperaturePoint.id],
            alarmTitle: `${deviceCode} 设备超温`,
            alarmMessage: `${deviceCode} 温度超过阈值`,
            condition: {
              type: 'comparison',
              pointCode: temperaturePoint.code,
              operator: '>=',
              value: 100,
            },
            recoveryCondition: {
              type: 'comparison',
              pointCode: temperaturePoint.code,
              operator: '<=',
              value: 80,
            },
          },
          {},
        );
        await this.rulesService.publishRule(rule.id, {});
        createdRuleCount += 1;
      }
    }

    const pressurePoint = pointByMetricKey.get('pressure');
    if (pressurePoint) {
      const code = `${TEST_RULE_PREFIX}-${deviceCode}-PRESS-HIGH`;
      if (!existingCodes.has(code)) {
        const rule = await this.rulesService.createRule(
          {
            code,
            name: `${deviceCode} pressure high`,
            sourceType: 'DEVICE',
            severity: 'MEDIUM',
            monitoringPointIds: [pressurePoint.id],
            alarmTitle: `${deviceCode} 压力超限`,
            alarmMessage: `${deviceCode} 压力超过阈值`,
            condition: {
              type: 'comparison',
              pointCode: pressurePoint.code,
              operator: '>=',
              value: 1.8,
            },
            recoveryCondition: {
              type: 'comparison',
              pointCode: pressurePoint.code,
              operator: '<=',
              value: 1.3,
            },
          },
          {},
        );
        await this.rulesService.publishRule(rule.id, {});
        createdRuleCount += 1;
      }
    }

    const vibrationPoint = pointByMetricKey.get('vibration');
    if (vibrationPoint) {
      const code = `${TEST_RULE_PREFIX}-${deviceCode}-VIB-HIGH`;
      if (!existingCodes.has(code)) {
        const rule = await this.rulesService.createRule(
          {
            code,
            name: `${deviceCode} vibration high`,
            sourceType: 'DEVICE',
            severity: 'HIGH',
            monitoringPointIds: [vibrationPoint.id],
            alarmTitle: `${deviceCode} 振动异常`,
            alarmMessage: `${deviceCode} 振动超过阈值`,
            condition: {
              type: 'comparison',
              pointCode: vibrationPoint.code,
              operator: '>=',
              value: 10,
            },
            recoveryCondition: {
              type: 'comparison',
              pointCode: vibrationPoint.code,
              operator: '<=',
              value: 5,
            },
          },
          {},
        );
        await this.rulesService.publishRule(rule.id, {});
        createdRuleCount += 1;
      }
    }

    return createdRuleCount;
  }

  private async readEquipmentArchive(deviceCodes?: string[]): Promise<EquipmentArchiveRecord[]> {
    const file = process.env.MASTER_DATA_DB_FILE
      ? resolve(process.env.MASTER_DATA_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'masterData.json');
    const database = JSON.parse(await readFile(file, 'utf8')) as {
      equipment?: Array<Record<string, unknown>>;
    };

    const normalized = (database.equipment ?? []).map((item) => ({
      code: String(item.code ?? ''),
      name: String(item.name ?? ''),
      deviceType: item.deviceType ? String(item.deviceType) : null,
      modelName: item.modelName ? String(item.modelName) : null,
      buildingName: item.buildingName ? String(item.buildingName) : null,
      manager: item.manager ? String(item.manager) : null,
      status: item.status ? String(item.status) : null,
    }));

    if (!deviceCodes || deviceCodes.length === 0) {
      return normalized;
    }

    const deviceCodeSet = new Set(deviceCodes);
    const filtered = normalized.filter((item) => deviceCodeSet.has(item.code));
    if (filtered.length !== deviceCodes.length) {
      const existingCodes = new Set(filtered.map((item) => item.code));
      const missingCode = deviceCodes.find((code) => !existingCodes.has(code));
      throw new NotFoundException(`Equipment archive not found: ${missingCode}`);
    }
    return filtered;
  }

  private async readMonitoringPointsDatabase(): Promise<MonitoringPointsDatabase> {
    return JSON.parse(await readFile(this.monitoringPointsDatabaseFilePath, 'utf8')) as MonitoringPointsDatabase;
  }

  private async findTestingPointsByDeviceCode(deviceCode: string): Promise<MonitoringPointRecord[]> {
    const database = await this.readMonitoringPointsDatabase();
    const points = (database.monitoringPoints as MonitoringPointRecord[]).filter(
      (point) =>
        point.deviceCode === deviceCode &&
        point.enabled &&
        point.status !== 'DELETED' &&
        this.isTestingPoint(point as unknown as Record<string, unknown>),
    );

    if (points.length === 0) {
      throw new NotFoundException(
        `Testing monitoring points not found for device ${deviceCode}`,
      );
    }

    return points;
  }

  private async writeMonitoringPointsDatabase(database: MonitoringPointsDatabase) {
    await writeFile(
      this.monitoringPointsDatabaseFilePath,
      `${JSON.stringify(database, null, 2)}\n`,
      'utf8',
    );
  }

  private ensureTestingAdapterConnection(database: MonitoringPointsDatabase) {
    if (
      database.adapterConnections.some(
        (connection) => connection.id === TEST_ADAPTER_CONNECTION_ID,
      )
    ) {
      return;
    }

    database.adapterConnections.unshift({
      id: TEST_ADAPTER_CONNECTION_ID,
      code: 'ADP-MOCK-TEST',
      name: 'Mock Testing Adapter',
      type: 'mock',
      enabled: true,
      status: 'ACTIVE',
    });
  }

  private get monitoringPointsDatabaseFilePath() {
    return process.env.MONITORING_POINTS_DB_FILE
      ? resolve(process.env.MONITORING_POINTS_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'monitoringPoints.json');
  }
}
