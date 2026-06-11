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

const fixedNow = new Date('2026-06-10T08:20:00.000Z');
const originalEnvironment = { ...process.env };

function restoreEnvironment(): void {
  for (const name of Object.keys(process.env)) {
    if (!(name in originalEnvironment)) {
      delete process.env[name];
    }
  }

  Object.assign(process.env, originalEnvironment);
}

function createAlarmStoreFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-disposal-alarm-e2e-'));
  const file = join(directory, 'alarms-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        alarms: [
          {
            id: 'alarm-001',
            fingerprint: 'rule-001:point-001',
            sourceType: 'DEVICE',
            sourceObjectId: 'point-001',
            sourceObjectCode: 'TMP-001',
            ruleId: 'rule-001',
            ruleCode: 'RULE-001',
            ruleVersionId: 'rule-version-001',
            severity: 'HIGH',
            title: 'Temperature High',
            message: 'Reaction vessel temperature exceeded threshold',
            status: 'ACTIVE',
            repeatCount: 1,
            firstOccurredAt: fixedNow.toISOString(),
            lastOccurredAt: fixedNow.toISOString(),
            recoveredAt: null,
            escalationHistory: [],
            payload: { pointCode: 'TMP-001', value: 90 },
          },
        ],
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

function createDisposalsFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-disposal-store-e2e-'));
  const file = join(directory, 'disposals-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        disposalRecords: [],
        auditLogs: [],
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

describe('disposal endpoints', () => {
  let app: INestApplication;
  let baseUrl: string;
  let disposalsFile: string;

  beforeEach(async () => {
    jest.resetModules();
    Object.assign(process.env, validEnvironment);
    process.env.ALARMS_DB_FILE = createAlarmStoreFile();
    disposalsFile = createDisposalsFile();
    process.env.DISPOSALS_DB_FILE = disposalsFile;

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

  it('enforces RBAC and supports pending/completed disposal queries', async () => {
    const forbidden = await requestJson<{ statusCode: number; message: string }>(
      baseUrl,
      '/api/monitoring/disposals/alarm-001',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': 'VIEWER',
          'x-user-ref': 'viewer-1',
        },
        body: JSON.stringify({
          action: 'ACKNOWLEDGE_ONLY',
          reason: 'accepted',
        }),
      },
    );

    expect(forbidden.status).toBe(403);

    const created = await requestJson<{
      code: number;
      data: { alarmId: string; action: string; status: string };
    }>(baseUrl, '/api/monitoring/disposals/alarm-001', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
      body: JSON.stringify({
        action: 'ACKNOWLEDGE_ONLY',
        reason: 'accepted after review',
      }),
    });

    expect(created.status).toBe(201);
    expect(created.body.data).toEqual(
      expect.objectContaining({
        alarmId: 'alarm-001',
        action: 'ACKNOWLEDGE_ONLY',
        status: 'COMPLETED',
      }),
    );

    const pending = await requestJson<{
      code: number;
      data: { total: number };
    }>(baseUrl, '/api/monitoring/disposals/pending', {
      headers: {
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
    });

    expect(pending.status).toBe(200);
    expect(pending.body.data.total).toBe(0);

    const completed = await requestJson<{
      code: number;
      data: { total: number; records: Array<{ action: string }> };
    }>(baseUrl, '/api/monitoring/disposals/completed', {
      headers: {
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
    });

    expect(completed.status).toBe(200);
    expect(completed.body.data.total).toBe(1);
    expect(completed.body.data.records[0].action).toBe('ACKNOWLEDGE_ONLY');

    const database = JSON.parse(readFileSync(disposalsFile, 'utf8')) as {
      auditLogs: Array<{ action: string; actorRef: string | null }>;
    };

    expect(database.auditLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'alarm.disposal.created',
          actorRef: 'safety-1',
        }),
      ]),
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

    expect(realtime.body.data.map((entry) => entry.event)).toContain('alarm.disposed');
  });
});
