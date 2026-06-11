import { Injectable, NotFoundException } from '@nestjs/common';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { AdapterRegistry } from '../integrations/adapter.registry.js';
import { MockAdapter } from '../integrations/adapters/mock/mock.adapter.js';
import type {
  MonitoredPointBinding,
  NormalizedTelemetry,
} from '../integrations/contracts/monitoring-adapter.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { AlarmService } from '../alarms/alarm.service.js';
import { RuleEvaluator } from '../rule-engine/domain/rule-evaluator.js';
import { RulesService } from '../rule-engine/rules.service.js';

type MonitoringPointRecord = {
  id: string;
  code: string;
  name: string;
  deviceCode?: string | null;
  metricKey: string;
  sourceAddress: string;
  adapterConnectionId: string;
  areaCode?: string | null;
  roomCode?: string | null;
  status: string;
  enabled: boolean;
};

type EquipmentArchiveRecord = {
  code: string;
  name: string | null;
  deviceType: string | null;
  modelName: string | null;
  buildingName: string | null;
  manager: string | null;
  status: string | null;
};

type LatestValueRecord = {
  pointCode: string;
  value: number | string | boolean;
  quality: string;
  metricKey: string;
  occurredAt: string;
  communicationStatus: 'ONLINE';
  areaCode?: string | null;
  roomCode?: string | null;
};

type TelemetryStore = {
  telemetrySamples: Array<
    NormalizedTelemetry & {
      monitoringPointId: string;
    }
  >;
  latestValues: Record<string, LatestValueRecord>;
  queuedEvaluations: Array<{
    idempotencyKey: string;
    pointCode: string;
    metricKey: string;
    occurredAt: string;
  }>;
};

type DeviceRuntimeRecord = {
  pointCode: string;
  pointName: string;
  metricKey: string;
  areaCode: string | null;
  roomCode: string | null;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  sampleCount: number;
  latestValue: number | string | boolean | null;
  deviceCode: string | null;
  deviceName: string | null;
  deviceType: string | null;
  modelName: string | null;
  buildingName: string | null;
  manager: string | null;
  deviceArchiveStatus: string | null;
  deviceArchiveMissing?: boolean;
};

@Injectable()
export class TelemetryService {
  private readonly ruleEvaluator = new RuleEvaluator();

  constructor(
    private readonly realtimeService: RealtimeService,
    private readonly adapterRegistry?: AdapterRegistry,
    private readonly rulesService?: RulesService,
    private readonly alarmService?: AlarmService,
  ) {}

  async ingest(message: NormalizedTelemetry): Promise<{ ingested: boolean; queued: boolean }> {
    const store = await this.readStore();
    const point = await this.findMonitoringPoint(message.pointCode);

    if (store.telemetrySamples.some((sample) => sample.idempotencyKey === message.idempotencyKey)) {
      return { ingested: false, queued: false };
    }

    store.telemetrySamples.push({
      ...message,
      monitoringPointId: point.id,
    });

    store.latestValues[message.pointCode] = {
      pointCode: message.pointCode,
      value: message.value,
      quality: message.quality,
      metricKey: message.metricKey,
      occurredAt: message.occurredAt,
      communicationStatus: 'ONLINE',
      areaCode: point.areaCode ?? null,
      roomCode: point.roomCode ?? null,
    };

    const shouldQueue = message.quality !== 'BAD';
    if (shouldQueue) {
      store.queuedEvaluations.push({
        idempotencyKey: message.idempotencyKey,
        pointCode: message.pointCode,
        metricKey: message.metricKey,
        occurredAt: message.occurredAt,
      });
    }

    await this.writeStore(store);
    this.publishTelemetryUpdated(point, store.latestValues[message.pointCode]);
    if (shouldQueue && this.rulesService && this.alarmService) {
      await this.evaluatePublishedRules(point, message, store);
    }

    return {
      ingested: true,
      queued: shouldQueue,
    };
  }

  async ingestBatch(messages: NormalizedTelemetry[]) {
    let ingestedCount = 0;
    let queuedCount = 0;

    for (const message of messages) {
      const result = await this.ingest(message);
      if (result.ingested) {
        ingestedCount += 1;
      }
      if (result.queued) {
        queuedCount += 1;
      }
    }

    return {
      ingestedCount,
      queuedCount,
    };
  }

  async ingestMockSource(config: { connectionId: string; seed?: string; tick: number }) {
    const adapter = this.adapterRegistry?.get('mock');
    if (!(adapter instanceof MockAdapter)) {
      throw new NotFoundException('Mock adapter is not available');
    }

    await adapter.connect({
      connectionId: config.connectionId,
      type: 'mock',
      seed: config.seed ?? 'default',
    });

    const monitoredPoints = (await this.readMonitoringPoints())
      .filter((point) => point.enabled && point.status !== 'DELETED')
      .map<MonitoredPointBinding>((point) => ({
        pointCode: point.code,
        metricKey: point.metricKey,
        sourceAddress: point.sourceAddress,
        dataType: 'number',
      }));

    const messages = await adapter.pullNormalized(monitoredPoints, { tick: config.tick });
    return this.ingestBatch(messages);
  }

  async getLatestByPointCode(pointCode: string): Promise<LatestValueRecord> {
    const store = await this.readStore();
    const latest = store.latestValues[pointCode];
    if (!latest) {
      throw new NotFoundException(`Latest telemetry not found: ${pointCode}`);
    }
    return latest;
  }

  async listDeviceRuntime(query: Record<string, string | undefined>) {
    const areaCode = query.areaCode;
    const roomCode = query.roomCode;
    const page = Number(query.page ?? '1');
    const pageSize = Number(query.pageSize ?? '10');
    const [store, points, equipmentArchive] = await Promise.all([
      this.readStore(),
      this.readMonitoringPoints(),
      this.readEquipmentArchive(),
    ]);
    const equipmentByCode = new Map(equipmentArchive.map((item) => [item.code, item]));

    const records = points
      .filter((point) => {
        if (!point.enabled || point.status === 'DELETED') {
          return false;
        }
        if (areaCode && point.areaCode !== areaCode) {
          return false;
        }
        if (roomCode && point.roomCode !== roomCode) {
          return false;
        }
        return true;
      })
      .flatMap<DeviceRuntimeRecord>((point) => {
        const samples = store.telemetrySamples
          .filter((sample) => sample.pointCode === point.code)
          .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt));

        if (samples.length === 0) {
          return [];
        }

        const first = samples[0];
        const last = samples.at(-1)!;
        const equipment = point.deviceCode ? equipmentByCode.get(point.deviceCode) : undefined;

        return [
          {
            pointCode: point.code,
            pointName: point.name,
            metricKey: point.metricKey,
            areaCode: point.areaCode ?? null,
            roomCode: point.roomCode ?? null,
            startedAt: first.occurredAt,
            endedAt: last.occurredAt,
            durationMinutes: Math.round(
              (Date.parse(last.occurredAt) - Date.parse(first.occurredAt)) / 60000,
            ),
            sampleCount: samples.length,
            latestValue: store.latestValues[point.code]?.value ?? null,
            deviceCode: point.deviceCode ?? null,
            deviceName: equipment?.name ?? null,
            deviceType: equipment?.deviceType ?? null,
            modelName: equipment?.modelName ?? null,
            buildingName: equipment?.buildingName ?? null,
            manager: equipment?.manager ?? null,
            deviceArchiveStatus: equipment?.status ?? null,
            deviceArchiveMissing: Boolean(point.deviceCode && !equipment),
          },
        ];
      });

    const start = (page - 1) * pageSize;
    return {
      page,
      pageSize,
      total: records.length,
      records: records.slice(start, start + pageSize),
    };
  }

  async readStoreForTests(): Promise<TelemetryStore> {
    return this.readStore();
  }

  private publishTelemetryUpdated(
    point: MonitoringPointRecord,
    latest: LatestValueRecord,
  ): void {
    const payload = {
      pointCode: latest.pointCode,
      value: latest.value,
      quality: latest.quality,
      metricKey: latest.metricKey,
      occurredAt: latest.occurredAt,
      areaCode: latest.areaCode,
      roomCode: latest.roomCode,
    };

    if (point.areaCode) {
      this.realtimeService.publish(`area:${point.areaCode}`, 'telemetry.updated', payload);
    }
    if (point.roomCode) {
      this.realtimeService.publish(`room:${point.roomCode}`, 'telemetry.updated', payload);
    }
  }

  private async evaluatePublishedRules(
    point: MonitoringPointRecord,
    message: NormalizedTelemetry,
    store: TelemetryStore,
  ): Promise<void> {
    const publishedRules = await this.rulesService!.listPublishedRules();
    const applicableRules = publishedRules.filter((rule) => rule.monitoringPointIds.includes(point.id));

    if (applicableRules.length === 0) {
      return;
    }

    const latestValues = Object.fromEntries(
      Object.entries(store.latestValues).map(([pointCode, latest]) => [
        pointCode,
        {
          pointCode: latest.pointCode,
          value: latest.value,
          occurredAt: latest.occurredAt,
        },
      ]),
    );

    const telemetryHistory = store.telemetrySamples.reduce<Record<string, Array<{
      pointCode: string;
      value: number | string | boolean;
      occurredAt: string;
    }>>>((accumulator, sample) => {
      const history = accumulator[sample.pointCode] ?? [];
      history.push({
        pointCode: sample.pointCode,
        value: sample.value,
        occurredAt: sample.occurredAt,
      });
      accumulator[sample.pointCode] = history;
      return accumulator;
    }, {});

    for (const rule of applicableRules) {
      const fingerprint = `${rule.id}:${point.id}`;
      const activeAlarm = await this.alarmService!.findActiveAlarmByFingerprint(fingerprint);
      const windowState = await this.alarmService!.getRuleWindowState(rule.id);
      const evaluation = this.ruleEvaluator.evaluate(rule.version.definition, {
        now: message.occurredAt,
        latestValues,
        telemetryHistory,
        eventHistory: [],
        windowState,
        activeAlarm: Boolean(activeAlarm),
        maintenanceWindows: rule.version.maintenanceWindows,
      });

      await this.alarmService!.processRuleEvaluation({
        fingerprint,
        sourceType: rule.sourceType,
        sourceObjectId: point.id,
        sourceObjectCode: point.deviceCode ?? point.code,
        ruleId: rule.id,
        ruleCode: rule.code,
        ruleVersionId: rule.version.id,
        severity: rule.severity,
        title: rule.alarmTitle,
        message: rule.alarmMessage,
        occurredAt: message.occurredAt,
        payload: {
          pointCode: point.code,
          value: message.value,
          quality: message.quality,
          metricKey: message.metricKey,
        },
        evaluation,
        escalation: rule.version.escalation,
      });
    }
  }

  private async findMonitoringPoint(pointCode: string): Promise<MonitoringPointRecord> {
    const points = await this.readMonitoringPoints();
    const point = points.find(
      (item) => item.code === pointCode && item.enabled && item.status !== 'DELETED',
    );
    if (!point) {
      throw new NotFoundException(`Monitoring point not found: ${pointCode}`);
    }
    return point;
  }

  private async readMonitoringPoints(): Promise<MonitoringPointRecord[]> {
    const file = process.env.MONITORING_POINTS_DB_FILE
      ? resolve(process.env.MONITORING_POINTS_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'monitoring-points-db.json');
    const database = JSON.parse(await readFile(file, 'utf8')) as {
      monitoringPoints: MonitoringPointRecord[];
    };
    return database.monitoringPoints ?? [];
  }

  private async readEquipmentArchive(): Promise<EquipmentArchiveRecord[]> {
    const file = process.env.MASTER_DATA_DB_FILE
      ? resolve(process.env.MASTER_DATA_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'masterData.json');
    const database = JSON.parse(await readFile(file, 'utf8')) as {
      equipment?: Array<Record<string, unknown>>;
    };
    return (database.equipment ?? []).map((item) => ({
      code: String(item.code ?? ''),
      name: item.name ? String(item.name) : null,
      deviceType: item.deviceType ? String(item.deviceType) : null,
      modelName: item.modelName ? String(item.modelName) : null,
      buildingName: item.buildingName ? String(item.buildingName) : null,
      manager: item.manager ? String(item.manager) : null,
      status: item.status ? String(item.status) : null,
    }));
  }

  private async readStore(): Promise<TelemetryStore> {
    return JSON.parse(await readFile(this.storeFilePath, 'utf8')) as TelemetryStore;
  }

  private async writeStore(store: TelemetryStore): Promise<void> {
    await writeFile(this.storeFilePath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  }

  private get storeFilePath(): string {
    return process.env.TELEMETRY_DB_FILE
      ? resolve(process.env.TELEMETRY_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'telemetry-db.json');
  }
}

export type { DeviceRuntimeRecord };
