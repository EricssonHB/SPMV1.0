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

const fixedNow = new Date('2026-06-10T06:30:00.000Z');
const originalEnvironment = { ...process.env };

function restoreEnvironment(): void {
  for (const name of Object.keys(process.env)) {
    if (!(name in originalEnvironment)) {
      delete process.env[name];
    }
  }

  Object.assign(process.env, originalEnvironment);
}

function createMonitoringPointsFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-alarm-points-e2e-'));
  const file = join(directory, 'monitoring-points-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        adapterConnections: [],
        monitoringPoints: [
          {
            id: 'point-001',
            code: 'TMP-001',
            name: 'reaction vessel temperature',
            metricKey: 'temperature',
            sourceAddress: 'mock://reactor/r102/temperature',
            adapterConnectionId: 'adapter-mock-01',
            areaCode: 'AREA-01',
            roomCode: 'ROOM-01',
            status: 'ACTIVE',
            enabled: true,
            metadata: {},
            createdAt: fixedNow.toISOString(),
            updatedAt: fixedNow.toISOString(),
            deletedAt: null,
          },
        ],
        alarmRules: [],
        auditLogs: [],
      },
      null,
      2,
    ),
    'utf8',
  );
  return file;
}

function createTelemetryFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-alarm-telemetry-e2e-'));
  const file = join(directory, 'telemetry-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        telemetrySamples: [],
        latestValues: {},
        queuedEvaluations: [],
      },
      null,
      2,
    ),
    'utf8',
  );
  return file;
}

function createRulesFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-alarm-rules-e2e-'));
  const file = join(directory, 'rules-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        rules: [
          {
            id: 'rule-001',
            code: 'RULE-001',
            name: 'temperature high',
            sourceType: 'DEVICE',
            severity: 'HIGH',
            status: 'PUBLISHED',
            monitoringPointIds: ['point-001'],
            alarmTitle: 'Temperature High',
            alarmMessage: 'Reaction vessel temperature exceeded threshold',
            draftVersionNumber: null,
            publishedVersionNumber: 1,
            currentDraftVersionId: null,
            publishedVersionId: 'rule-version-001',
            createdAt: fixedNow.toISOString(),
            updatedAt: fixedNow.toISOString(),
            disabledAt: null,
          },
        ],
        ruleVersions: [
          {
            id: 'rule-version-001',
            ruleId: 'rule-001',
            versionNumber: 1,
            status: 'PUBLISHED',
            definition: {
              code: 'RULE-001',
              name: 'temperature high',
              sourceType: 'DEVICE',
              severity: 'HIGH',
              condition: {
                type: 'comparison',
                pointCode: 'TMP-001',
                operator: '>=',
                value: 85,
              },
              recoveryCondition: {
                type: 'comparison',
                pointCode: 'TMP-001',
                operator: '<=',
                value: 75,
              },
            },
            monitoringPointIds: ['point-001'],
            alarmTitle: 'Temperature High',
            alarmMessage: 'Reaction vessel temperature exceeded threshold',
            maintenanceWindows: [],
            escalation: {
              repeatCountThreshold: 3,
              targetSeverity: 'CRITICAL',
            },
            createdAt: fixedNow.toISOString(),
            updatedAt: fixedNow.toISOString(),
            publishedAt: fixedNow.toISOString(),
          },
        ],
        auditLogs: [],
      },
      null,
      2,
    ),
    'utf8',
  );
  return file;
}

function createAlarmsFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-alarm-store-e2e-'));
  const file = join(directory, 'alarms-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        alarms: [],
        occurrences: [],
        ruleWindows: {},
      },
      null,
      2,
    ),
    'utf8',
  );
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

describe('alarm flow', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeEach(async () => {
    jest.resetModules();
    Object.assign(process.env, validEnvironment);
    process.env.MONITORING_POINTS_DB_FILE = createMonitoringPointsFile();
    process.env.TELEMETRY_DB_FILE = createTelemetryFile();
    process.env.RULES_DB_FILE = createRulesFile();
    process.env.ALARMS_DB_FILE = createAlarmsFile();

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

  it('creates one active alarm for repeated rule hits, escalates on repeats, recovers, and publishes realtime events', async () => {
    const first = await requestJson<{ code: number; data: { ingestedCount: number } }>(
      baseUrl,
      '/api/monitoring/telemetry/ingest',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: [
            {
              adapterType: 'mock',
              messageId: 'msg-1',
              idempotencyKey: 'msg-1',
              pointCode: 'TMP-001',
              metricKey: 'temperature',
              occurredAt: '2026-06-10T06:30:00.000Z',
              quality: 'GOOD',
              sourceAddress: 'mock://reactor/r102/temperature',
              unit: 'C',
              value: 90,
              attributes: {},
            },
          ],
        }),
      },
    );

    expect(first.status).toBe(200);

    await requestJson(baseUrl, '/api/monitoring/telemetry/ingest', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            adapterType: 'mock',
            messageId: 'msg-2',
            idempotencyKey: 'msg-2',
            pointCode: 'TMP-001',
            metricKey: 'temperature',
            occurredAt: '2026-06-10T06:30:10.000Z',
            quality: 'GOOD',
            sourceAddress: 'mock://reactor/r102/temperature',
            unit: 'C',
            value: 91,
            attributes: {},
          },
          {
            adapterType: 'mock',
            messageId: 'msg-3',
            idempotencyKey: 'msg-3',
            pointCode: 'TMP-001',
            metricKey: 'temperature',
            occurredAt: '2026-06-10T06:30:20.000Z',
            quality: 'GOOD',
            sourceAddress: 'mock://reactor/r102/temperature',
            unit: 'C',
            value: 92,
            attributes: {},
          },
          {
            adapterType: 'mock',
            messageId: 'msg-4',
            idempotencyKey: 'msg-4',
            pointCode: 'TMP-001',
            metricKey: 'temperature',
            occurredAt: '2026-06-10T06:31:00.000Z',
            quality: 'GOOD',
            sourceAddress: 'mock://reactor/r102/temperature',
            unit: 'C',
            value: 70,
            attributes: {},
          },
        ],
      }),
    });

    const alarms = await requestJson<{
      code: number;
      data: { total: number; records: Array<{ status: string; repeatCount: number; severity: string }> };
    }>(baseUrl, '/api/monitoring/alarms?sourceType=DEVICE', {
      headers: {
        'x-user-role': 'VIEWER',
        'x-user-ref': 'viewer-1',
      },
    });

    expect(alarms.status).toBe(200);
    expect(alarms.body.data.total).toBe(1);
    expect(alarms.body.data.records[0]).toEqual(
      expect.objectContaining({
        status: 'RECOVERED',
        repeatCount: 3,
        severity: 'CRITICAL',
      }),
    );

    const realtime = await requestJson<{
      code: number;
      data: Array<{ event: string }>;
    }>(baseUrl, '/api/monitoring/realtime/events/alarm/all', {
      headers: {
        'x-user-role': 'VIEWER',
        'x-user-ref': 'viewer-1',
      },
    });

    expect(realtime.status).toBe(200);
    expect(realtime.body.data.map((entry) => entry.event)).toEqual(
      expect.arrayContaining(['alarm.created', 'alarm.updated', 'alarm.recovered']),
    );
  });
});
