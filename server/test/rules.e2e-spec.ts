import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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

const fixedNow = new Date('2026-06-10T05:10:00.000Z');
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
  const directory = mkdtempSync(join(tmpdir(), 'psm-rules-points-e2e-'));
  const databaseFile = join(directory, 'monitoring-points-db.json');
  writeFileSync(
    databaseFile,
    JSON.stringify(
      {
        adapterConnections: [
          {
            id: 'adapter-mock-01',
            code: 'MOCK-01',
            name: 'Mock Adapter',
            type: 'MOCK',
            enabled: true,
            status: 'CONNECTED',
          },
        ],
        monitoringPoints: [
          {
            id: 'point-001',
            code: 'TMP-001',
            name: 'reaction vessel temperature',
            metricKey: 'temperature',
            sourceAddress: 'opc.tcp://r102/temp',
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
  return databaseFile;
}

function createRulesFile(seed?: Record<string, unknown>) {
  const directory = mkdtempSync(join(tmpdir(), 'psm-rules-db-e2e-'));
  const databaseFile = join(directory, 'rules-db.json');
  writeFileSync(
    databaseFile,
    JSON.stringify(
      {
        rules: [],
        ruleVersions: [],
        auditLogs: [],
        ...seed,
      },
      null,
      2,
    ),
    'utf8',
  );
  return databaseFile;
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

describe('rules endpoints', () => {
  let app: INestApplication;
  let baseUrl: string;
  let rulesDbFile: string;

  beforeEach(async () => {
    jest.resetModules();
    Object.assign(process.env, validEnvironment);
    process.env.MONITORING_POINTS_DB_FILE = createMonitoringPointsFile();
    rulesDbFile = createRulesFile();
    process.env.RULES_DB_FILE = rulesDbFile;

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

  it('enforces RBAC for mutating rule operations', async () => {
    const response = await requestJson<{ statusCode: number; message: string }>(
      baseUrl,
      '/api/monitoring/rules',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': 'VIEWER',
          'x-user-ref': 'viewer-1',
        },
        body: JSON.stringify({
          code: 'RULE-001',
          name: 'temperature high',
          sourceType: 'DEVICE',
          severity: 'HIGH',
          monitoringPointIds: ['point-001'],
          alarmTitle: 'Temperature High',
          alarmMessage: 'Reaction vessel temperature exceeded threshold',
          condition: {
            type: 'comparison',
            pointCode: 'TMP-001',
            operator: '>=',
            value: 85,
          },
        }),
      },
    );

    expect(response.status).toBe(403);
    expect(response.body.message).toContain('Forbidden');
  });

  it('creates drafts, publishes immutable versions, clones new versions, test-runs, and disables published rules', async () => {
    const created = await requestJson<{
      code: number;
      data: { id: string; status: string; draftVersionNumber: number };
    }>(baseUrl, '/api/monitoring/rules', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
      body: JSON.stringify({
        code: 'RULE-001',
        name: 'temperature high',
        sourceType: 'DEVICE',
        severity: 'HIGH',
        monitoringPointIds: ['point-001'],
        alarmTitle: 'Temperature High',
        alarmMessage: 'Reaction vessel temperature exceeded threshold',
        condition: {
          type: 'group',
          operator: 'AND',
          children: [
            {
              type: 'comparison',
              pointCode: 'TMP-001',
              operator: '>=',
              value: 85,
            },
            {
              type: 'duration',
              seconds: 30,
            },
          ],
        },
        recoveryCondition: {
          type: 'comparison',
          pointCode: 'TMP-001',
          operator: '<=',
          value: 75,
        },
      }),
    });

    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('DRAFT');
    expect(created.body.data.draftVersionNumber).toBe(1);

    const tested = await requestJson<{
      code: number;
      data: { matched: boolean; triggered: boolean; recovered: boolean };
    }>(baseUrl, `/api/monitoring/rules/${created.body.data.id}/test-run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
      body: JSON.stringify({
        context: {
          now: '2026-06-10T05:10:31.000Z',
          latestValues: {
            'TMP-001': {
              pointCode: 'TMP-001',
              value: 90,
              occurredAt: '2026-06-10T05:10:31.000Z',
            },
          },
          telemetryHistory: {
            'TMP-001': [
              {
                pointCode: 'TMP-001',
                value: 90,
                occurredAt: '2026-06-10T05:10:00.000Z',
              },
              {
                pointCode: 'TMP-001',
                value: 91,
                occurredAt: '2026-06-10T05:10:31.000Z',
              },
            ],
          },
          eventHistory: [],
          windowState: {
            durationAnchors: {
              condition: '2026-06-10T05:10:00.000Z',
            },
          },
          activeAlarm: false,
          maintenanceWindows: [],
        },
      }),
    });

    expect(tested.status).toBe(200);
    expect(tested.body.data.triggered).toBe(true);

    const published = await requestJson<{
      code: number;
      data: { status: string; publishedVersionNumber: number };
    }>(baseUrl, `/api/monitoring/rules/${created.body.data.id}/publish`, {
      method: 'POST',
      headers: {
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
    });

    expect(published.status).toBe(200);
    expect(published.body.data.status).toBe('PUBLISHED');
    expect(published.body.data.publishedVersionNumber).toBe(1);

    const immutable = await requestJson<{ statusCode: number; message: string }>(
      baseUrl,
      `/api/monitoring/rules/${created.body.data.id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': 'SAFETY_MANAGER',
          'x-user-ref': 'safety-1',
        },
        body: JSON.stringify({
          alarmTitle: 'Should Fail',
        }),
      },
    );

    expect(immutable.status).toBe(409);
    expect(immutable.body.message).toContain('Published rules cannot be modified directly');

    const cloned = await requestJson<{
      code: number;
      data: { status: string; draftVersionNumber: number; publishedVersionNumber: number };
    }>(baseUrl, `/api/monitoring/rules/${created.body.data.id}/new-version`, {
      method: 'POST',
      headers: {
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
    });

    expect(cloned.status).toBe(201);
    expect(cloned.body.data.status).toBe('DRAFT');
    expect(cloned.body.data.draftVersionNumber).toBe(2);
    expect(cloned.body.data.publishedVersionNumber).toBe(1);

    const updatedDraft = await requestJson<{
      code: number;
      data: { alarmTitle: string; draftVersionNumber: number };
    }>(baseUrl, `/api/monitoring/rules/${created.body.data.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
      body: JSON.stringify({
        alarmTitle: 'Temperature High v2',
      }),
    });

    expect(updatedDraft.status).toBe(200);
    expect(updatedDraft.body.data.alarmTitle).toBe('Temperature High v2');
    expect(updatedDraft.body.data.draftVersionNumber).toBe(2);

    const disabled = await requestJson<{
      code: number;
      data: { status: string };
    }>(baseUrl, `/api/monitoring/rules/${created.body.data.id}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
      body: JSON.stringify({
        status: 'DISABLED',
      }),
    });

    expect(disabled.status).toBe(200);
    expect(disabled.body.data.status).toBe('DISABLED');

    const listed = await requestJson<{
      code: number;
      data: { total: number; records: Array<{ code: string; status: string }> };
    }>(baseUrl, '/api/monitoring/rules?page=1&pageSize=10', {
      headers: {
        'x-user-role': 'VIEWER',
        'x-user-ref': 'viewer-1',
      },
    });

    expect(listed.status).toBe(200);
    expect(listed.body.data.total).toBe(1);
    expect(listed.body.data.records[0]).toEqual(
      expect.objectContaining({
        code: 'RULE-001',
        status: 'DISABLED',
      }),
    );

    const database = JSON.parse(readFileSync(rulesDbFile, 'utf8')) as {
      ruleVersions: Array<{ versionNumber: number; status: string }>;
      auditLogs: Array<{ action: string; actorRef: string | null }>;
    };

    expect(database.ruleVersions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ versionNumber: 1, status: 'PUBLISHED' }),
        expect.objectContaining({ versionNumber: 2, status: 'DRAFT' }),
      ]),
    );
    expect(database.auditLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'rule.created', actorRef: 'safety-1' }),
        expect.objectContaining({ action: 'rule.published', actorRef: 'safety-1' }),
        expect.objectContaining({ action: 'rule.new-version-created', actorRef: 'safety-1' }),
        expect.objectContaining({ action: 'rule.status-updated', actorRef: 'safety-1' }),
      ]),
    );
  });
});
