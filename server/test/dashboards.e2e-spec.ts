import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

const validEnvironment = {
  DATABASE_URL: 'postgresql://psm:psm@localhost:5432/psm',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  JWT_SECRET: 'replace-with-at-least-32-random-characters',
  MOCK_SOURCE_ENABLED: 'true',
};

const originalEnvironment = { ...process.env };

function restoreEnvironment(): void {
  for (const name of Object.keys(process.env)) {
    if (!(name in originalEnvironment)) {
      delete process.env[name];
    }
  }

  Object.assign(process.env, originalEnvironment);
}

function writeJsonFile(prefix: string, fileName: string, content: unknown): string {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  const file = join(directory, fileName);
  writeFileSync(file, JSON.stringify(content, null, 2), 'utf8');
  return file;
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${baseUrl}${path}`, init);
  return {
    status: response.status,
    body: (await response.json()) as T,
  };
}

describe('dashboards and device runtime', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeEach(async () => {
    jest.resetModules();
    Object.assign(process.env, validEnvironment);
    process.env.MONITORING_POINTS_DB_FILE = writeJsonFile(
      'psm-dashboard-points-',
      'monitoring-points.json',
      {
        adapterConnections: [],
        monitoringPoints: [
          {
            id: 'point-001',
            code: 'TMP-001',
            name: 'reactor temperature',
            metricKey: 'temperature',
            sourceAddress: 'mock://reactor/r102/temperature',
            adapterConnectionId: 'adapter-mock-01',
            areaCode: 'AREA-01',
            roomCode: 'ROOM-01',
            status: 'ACTIVE',
            enabled: true,
            metadata: {},
            createdAt: '2026-06-11T00:00:00.000Z',
            updatedAt: '2026-06-11T00:00:00.000Z',
            deletedAt: null,
          },
          {
            id: 'point-002',
            code: 'TMP-002',
            name: 'compressor pressure',
            metricKey: 'pressure',
            sourceAddress: 'mock://compressor/a1/pressure',
            adapterConnectionId: 'adapter-mock-01',
            areaCode: 'AREA-02',
            roomCode: 'ROOM-02',
            status: 'ACTIVE',
            enabled: true,
            metadata: {},
            createdAt: '2026-06-11T00:00:00.000Z',
            updatedAt: '2026-06-11T00:00:00.000Z',
            deletedAt: null,
          },
        ],
        alarmRules: [],
        auditLogs: [],
      },
    );
    process.env.TELEMETRY_DB_FILE = writeJsonFile('psm-dashboard-telemetry-', 'telemetry.json', {
      telemetrySamples: [
        {
          monitoringPointId: 'point-001',
          pointCode: 'TMP-001',
          metricKey: 'temperature',
          value: 52,
          quality: 'GOOD',
          occurredAt: '2026-06-11T00:00:00.000Z',
          adapterType: 'mock',
          messageId: 'msg-1',
          idempotencyKey: 'msg-1',
          sourceAddress: 'mock://reactor/r102/temperature',
          unit: 'C',
          attributes: {},
        },
        {
          monitoringPointId: 'point-001',
          pointCode: 'TMP-001',
          metricKey: 'temperature',
          value: 55,
          quality: 'GOOD',
          occurredAt: '2026-06-11T01:30:00.000Z',
          adapterType: 'mock',
          messageId: 'msg-2',
          idempotencyKey: 'msg-2',
          sourceAddress: 'mock://reactor/r102/temperature',
          unit: 'C',
          attributes: {},
        },
      ],
      latestValues: {
        'TMP-001': {
          pointCode: 'TMP-001',
          value: 55,
          quality: 'GOOD',
          metricKey: 'temperature',
          occurredAt: '2026-06-11T01:30:00.000Z',
          communicationStatus: 'ONLINE',
          areaCode: 'AREA-01',
          roomCode: 'ROOM-01',
        },
      },
      queuedEvaluations: [],
    });
    process.env.ALARMS_DB_FILE = writeJsonFile('psm-dashboard-alarms-', 'alarms.json', {
      alarms: [
        {
          id: 'alarm-device-001',
          fingerprint: 'device:1',
          sourceType: 'DEVICE',
          sourceObjectId: 'point-001',
          sourceObjectCode: 'TMP-001',
          ruleId: 'rule-001',
          ruleCode: 'RULE-001',
          ruleVersionId: 'rule-version-001',
          severity: 'HIGH',
          title: 'Temperature High',
          message: 'Temperature high',
          status: 'ACTIVE',
          repeatCount: 1,
          firstOccurredAt: '2026-06-11T01:30:00.000Z',
          lastOccurredAt: '2026-06-11T01:30:00.000Z',
          recoveredAt: null,
          escalationHistory: [],
          payload: {},
        },
        {
          id: 'alarm-video-001',
          fingerprint: 'video:1',
          sourceType: 'VIDEO',
          sourceObjectId: 'camera-001',
          sourceObjectCode: 'CAM-001',
          ruleId: 'video-rule-001',
          ruleCode: 'VIDEO-001',
          ruleVersionId: 'video-rule-version-001',
          severity: 'MEDIUM',
          title: 'Helmet missing',
          message: 'Helmet missing',
          status: 'ACTIVE',
          repeatCount: 1,
          firstOccurredAt: '2026-06-11T01:20:00.000Z',
          lastOccurredAt: '2026-06-11T01:20:00.000Z',
          recoveredAt: null,
          escalationHistory: [],
          payload: {},
        },
        {
          id: 'alarm-personnel-001',
          fingerprint: 'personnel:1',
          sourceType: 'PERSONNEL',
          sourceObjectId: 'person-001',
          sourceObjectCode: 'EMP-001',
          ruleId: 'person-rule-001',
          ruleCode: 'PERSON-001',
          ruleVersionId: 'person-rule-version-001',
          severity: 'CRITICAL',
          title: 'SOS alarm',
          message: 'SOS alarm',
          status: 'ACTIVE',
          repeatCount: 1,
          firstOccurredAt: '2026-06-11T01:10:00.000Z',
          lastOccurredAt: '2026-06-11T01:10:00.000Z',
          recoveredAt: null,
          escalationHistory: [],
          payload: {},
        },
      ],
      occurrences: [],
      ruleWindows: {},
    });

    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
    baseUrl = await app.getUrl();
  });

  afterEach(async () => {
    await app?.close();
    restoreEnvironment();
  });

  it('provides area-filtered device runtime and aggregated dashboard summaries', async () => {
    const runtime = await requestJson<{
      code: number;
      data: {
        total: number;
        records: Array<{ pointCode: string; durationMinutes: number; latestValue: number }>;
      };
    }>(baseUrl, '/api/monitoring/device-runtime?areaCode=AREA-01');

    expect(runtime.status).toBe(200);
    expect(runtime.body.data.total).toBe(1);
    expect(runtime.body.data.records[0]).toEqual(
      expect.objectContaining({
        pointCode: 'TMP-001',
        durationMinutes: 90,
        latestValue: 55,
      }),
    );

    const production = await requestJson<{
      code: number;
      data: {
        deviceCount: number;
        onlineDeviceCount: number;
        activeAlarmCount: number;
      };
    }>(baseUrl, '/api/monitoring/dashboards/production-line?areaCode=AREA-01');

    expect(production.status).toBe(200);
    expect(production.body.data).toEqual({
      deviceCount: 1,
      onlineDeviceCount: 1,
      activeAlarmCount: 1,
    });

    const video = await requestJson<{
      code: number;
      data: { activeAlarmCount: number };
    }>(baseUrl, '/api/monitoring/dashboards/video');

    expect(video.status).toBe(200);
    expect(video.body.data.activeAlarmCount).toBe(1);

    const personnel = await requestJson<{
      code: number;
      data: { activeAlarmCount: number };
    }>(baseUrl, '/api/monitoring/dashboards/personnel');

    expect(personnel.status).toBe(200);
    expect(personnel.body.data.activeAlarmCount).toBe(1);
  });
});
