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

const fixedNow = new Date('2026-06-10T09:20:00.000Z');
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
  const directory = mkdtempSync(join(tmpdir(), 'psm-hazard-alarm-e2e-'));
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
  const directory = mkdtempSync(join(tmpdir(), 'psm-hazard-disposals-e2e-'));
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

function createOutboxFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-hazard-outbox-e2e-'));
  const file = join(directory, 'hazard-outbox-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        outboxRecords: [],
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

describe('hazard task outbox flow', () => {
  let app: INestApplication;
  let baseUrl: string;
  let outboxFile: string;
  let disposalsFile: string;

  beforeEach(async () => {
    jest.resetModules();
    Object.assign(process.env, validEnvironment);
    process.env.ALARMS_DB_FILE = createAlarmStoreFile();
    disposalsFile = createDisposalsFile();
    outboxFile = createOutboxFile();
    process.env.DISPOSALS_DB_FILE = disposalsFile;
    process.env.HAZARD_OUTBOX_DB_FILE = outboxFile;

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

  it('creates CREATE_HAZARD_TASK outbox records and processes them with idempotent task backfill', async () => {
    const disposed = await requestJson<{
      code: number;
      data: { id: string; status: string; action: string };
    }>(baseUrl, '/api/monitoring/disposals/alarm-001', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SAFETY_MANAGER',
        'x-user-ref': 'safety-1',
      },
      body: JSON.stringify({
        action: 'CREATE_HAZARD_TASK',
        reason: 'requires investigation',
      }),
    });

    expect(disposed.status).toBe(201);
    expect(disposed.body.data).toEqual(
      expect.objectContaining({
        action: 'CREATE_HAZARD_TASK',
        status: 'PENDING',
      }),
    );

    const processResult = await requestJson<{
      code: number;
      data: { processed: boolean; status: string };
    }>(baseUrl, '/api/monitoring/integrations/outbox/process-next', {
      method: 'POST',
      headers: {
        'x-user-role': 'SYSTEM_ADMIN',
        'x-user-ref': 'admin-1',
      },
    });

    expect(processResult.status).toBe(200);
    expect(processResult.body.data.status).toBe('SUCCEEDED');

    const list = await requestJson<{
      code: number;
      data: {
        total: number;
        records: Array<{ status: string; aggregateId: string; attempts: number }>;
      };
    }>(baseUrl, '/api/monitoring/integrations/outbox?status=SUCCEEDED');

    expect(list.status).toBe(200);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.records[0]).toEqual(
      expect.objectContaining({
        status: 'SUCCEEDED',
        aggregateId: disposed.body.data.id,
        attempts: 1,
      }),
    );

    const retrySame = await requestJson<{
      code: number;
      data: { processed: boolean };
    }>(baseUrl, '/api/monitoring/integrations/outbox/process-next', {
      method: 'POST',
      headers: {
        'x-user-role': 'SYSTEM_ADMIN',
        'x-user-ref': 'admin-1',
      },
    });

    expect(retrySame.status).toBe(200);
    expect(retrySame.body.data.processed).toBe(false);

    const outboxStore = JSON.parse(readFileSync(outboxFile, 'utf8')) as {
      outboxRecords: Array<{ status: string; idempotencyKey: string }>;
    };
    const disposalsStore = JSON.parse(readFileSync(disposalsFile, 'utf8')) as {
      disposalRecords: Array<{ status: string; hazardTaskId: string | null; hazardTaskCode: string | null }>;
    };

    expect(outboxStore.outboxRecords).toHaveLength(1);
    expect(outboxStore.outboxRecords[0]).toEqual(
      expect.objectContaining({
        status: 'SUCCEEDED',
        idempotencyKey: `alarm-disposal:${disposed.body.data.id}`,
      }),
    );
    expect(disposalsStore.disposalRecords[0]).toEqual(
      expect.objectContaining({
        status: 'COMPLETED',
        hazardTaskId: expect.any(String),
        hazardTaskCode: expect.stringMatching(/^HZ-/),
      }),
    );
  });
});
