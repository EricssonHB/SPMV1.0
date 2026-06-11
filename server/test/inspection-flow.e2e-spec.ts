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

const fixedNow = new Date('2026-06-11T01:00:00.000Z');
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
  const directory = mkdtempSync(join(tmpdir(), 'psm-inspection-points-e2e-'));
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
            name: 'reactor temperature',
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

function createAlarmsFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-inspection-alarms-e2e-'));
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

function createTelemetryFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-inspection-telemetry-e2e-'));
  const file = join(directory, 'telemetry-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        telemetrySamples: [],
        latestValues: {
          'TMP-001': {
            pointCode: 'TMP-001',
            value: 88,
            quality: 'GOOD',
            metricKey: 'temperature',
            occurredAt: fixedNow.toISOString(),
            communicationStatus: 'ONLINE',
            areaCode: 'AREA-01',
            roomCode: 'ROOM-01',
          },
        },
        queuedEvaluations: [],
      },
      null,
      2,
    ),
    'utf8',
  );
  return file;
}

function createInspectionsFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-inspections-e2e-'));
  const file = join(directory, 'inspections-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        tasks: [
          {
            id: 'inspection-task-001',
            code: 'INSP-001',
            name: 'reactor temperature patrol',
            areaCode: 'AREA-01',
            targetType: 'DEVICE',
            targetId: 'point-001',
            targetCode: 'TMP-001',
            scheduleType: 'INTERVAL',
            intervalMinutes: 30,
            latestValueThreshold: {
              comparator: '>=',
              value: 80,
            },
            status: 'ACTIVE',
            lastExecutedAt: '2026-06-11T00:00:00.000Z',
            createdAt: fixedNow.toISOString(),
            updatedAt: fixedNow.toISOString(),
          },
        ],
        executions: [],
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

describe('inspection flow', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeEach(async () => {
    jest.resetModules();
    Object.assign(process.env, validEnvironment);
    process.env.MONITORING_POINTS_DB_FILE = createMonitoringPointsFile();
    process.env.ALARMS_DB_FILE = createAlarmsFile();
    process.env.TELEMETRY_DB_FILE = createTelemetryFile();
    process.env.INSPECTIONS_DB_FILE = createInspectionsFile();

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

  it('runs due inspections, records abnormal execution, and creates a unified alarm', async () => {
    const tasks = await requestJson<{
      code: number;
      data: {
        total: number;
        records: Array<{ id: string; code: string; status: string; intervalMinutes: number }>;
      };
    }>(baseUrl, '/api/monitoring/inspection-tasks?areaCode=AREA-01&status=ACTIVE');

    expect(tasks.status).toBe(200);
    expect(tasks.body.data.total).toBe(1);
    expect(tasks.body.data.records[0]).toEqual(
      expect.objectContaining({
        id: 'inspection-task-001',
        code: 'INSP-001',
        status: 'ACTIVE',
        intervalMinutes: 30,
      }),
    );

    const runDue = await requestJson<{
      code: number;
      data: { triggeredCount: number; abnormalCount: number };
    }>(baseUrl, '/api/monitoring/inspection-tasks/run-due?now=2026-06-11T01:00:00.000Z', {
      method: 'POST',
    });

    expect(runDue.status).toBe(200);
    expect(runDue.body.data).toEqual({
      triggeredCount: 1,
      abnormalCount: 1,
    });

    const executions = await requestJson<{
      code: number;
      data: {
        total: number;
        records: Array<{ result: string; triggerType: string; taskCode: string }>;
      };
    }>(baseUrl, '/api/monitoring/inspection-tasks/inspection-task-001/executions');

    expect(executions.status).toBe(200);
    expect(executions.body.data.total).toBe(1);
    expect(executions.body.data.records[0]).toEqual(
      expect.objectContaining({
        result: 'ABNORMAL',
        triggerType: 'SCHEDULED',
        taskCode: 'INSP-001',
      }),
    );

    const alarms = await requestJson<{
      code: number;
      data: { total: number; records: Array<{ title: string; sourceObjectCode: string; status: string }> };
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
        title: 'Inspection abnormal',
        sourceObjectCode: 'TMP-001',
        status: 'ACTIVE',
      }),
    );
  });
});
