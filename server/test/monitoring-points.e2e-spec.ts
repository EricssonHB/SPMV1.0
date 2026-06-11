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

const fixedNow = new Date('2026-06-10T03:10:00.000Z');
const originalEnvironment = { ...process.env };

function restoreEnvironment(): void {
  for (const name of Object.keys(process.env)) {
    if (!(name in originalEnvironment)) {
      delete process.env[name];
    }
  }

  Object.assign(process.env, originalEnvironment);
}

function createDatabaseFile(seed?: Record<string, unknown>) {
  const directory = mkdtempSync(join(tmpdir(), 'psm-monitoring-points-e2e-'));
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
        monitoringPoints: [],
        alarmRules: [],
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

describe('monitoring points endpoints', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeEach(async () => {
    jest.resetModules();
    Object.assign(process.env, validEnvironment);
    process.env.MONITORING_POINTS_DB_FILE = createDatabaseFile({
      monitoringPoints: [
        {
          id: 'point-001',
          code: 'TMP-001',
          name: 'reaction vessel temperature',
          metricKey: 'temperature',
          sourceAddress: 'opc.tcp://r102/temp',
          adapterConnectionId: 'adapter-mock-01',
          areaCode: 'AREA-01',
          status: 'ACTIVE',
          enabled: true,
          metadata: { precision: 2 },
          createdAt: fixedNow.toISOString(),
          updatedAt: fixedNow.toISOString(),
          deletedAt: null,
        },
      ],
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

  it('lists points with pagination and filters active records only', async () => {
    const response = await requestJson<{
      code: number;
      data: {
        total: number;
        records: Array<{ code: string; enabled: boolean }>;
      };
    }>(baseUrl, '/api/monitoring/points?page=1&pageSize=10&keyword=reaction', {
      headers: {
        'x-user-role': 'VIEWER',
        'x-user-ref': 'viewer-1',
      },
    });

    expect(response.status).toBe(200);
    expect(response.body.code).toBe(200);
    expect(response.body.data.total).toBe(1);
    expect(response.body.data.records[0]).toEqual(
      expect.objectContaining({
        code: 'TMP-001',
        enabled: true,
      }),
    );
  });

  it('enforces RBAC for write operations', async () => {
    const response = await requestJson<{ statusCode: number; message: string }>(
      baseUrl,
      '/api/monitoring/points',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': 'VIEWER',
          'x-user-ref': 'viewer-1',
        },
        body: JSON.stringify({
          code: 'TMP-002',
          name: 'tank pressure',
          metricKey: 'pressure',
          sourceAddress: 'opc.tcp://tank-01/pressure',
          adapterConnectionId: 'adapter-mock-01',
        }),
      },
    );

    expect(response.status).toBe(403);
    expect(response.body.message).toContain('Forbidden');
  });

  it('creates, updates, previews, toggles, exports, imports, and soft deletes monitoring points', async () => {
    const created = await requestJson<{
      code: number;
      data: { id: string; code: string; name: string };
    }>(baseUrl, '/api/monitoring/points', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SYSTEM_ADMIN',
        'x-user-ref': 'admin-1',
      },
      body: JSON.stringify({
        code: 'TMP-002',
        name: 'tank pressure',
        metricKey: 'pressure',
        sourceAddress: 'opc.tcp://tank-01/pressure',
        adapterConnectionId: 'adapter-mock-01',
      }),
    });

    expect(created.status).toBe(201);
    expect(created.body.data.code).toBe('TMP-002');

    const updated = await requestJson<{
      code: number;
      data: { name: string; roomCode: string };
    }>(baseUrl, `/api/monitoring/points/${created.body.data.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SYSTEM_ADMIN',
        'x-user-ref': 'admin-1',
      },
      body: JSON.stringify({
        name: 'tank pressure updated',
        roomCode: 'ROOM-99',
      }),
    });

    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('tank pressure updated');
    expect(updated.body.data.roomCode).toBe('ROOM-99');

    const preview = await requestJson<{
      code: number;
      data: { pointCode: string; sample: { metricKey: string } };
    }>(baseUrl, `/api/monitoring/points/${created.body.data.id}/preview`, {
      headers: {
        'x-user-role': 'INTEGRATION_ENGINEER',
        'x-user-ref': 'engineer-1',
      },
    });

    expect(preview.status).toBe(200);
    expect(preview.body.data.pointCode).toBe('TMP-002');
    expect(preview.body.data.sample.metricKey).toBe('pressure');

    const disabled = await requestJson<{
      code: number;
      data: { enabled: boolean; status: string };
    }>(baseUrl, `/api/monitoring/points/${created.body.data.id}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SYSTEM_ADMIN',
        'x-user-ref': 'admin-1',
      },
      body: JSON.stringify({ enabled: false }),
    });

    expect(disabled.status).toBe(200);
    expect(disabled.body.data.enabled).toBe(false);
    expect(disabled.body.data.status).toBe('INACTIVE');

    const exported = await requestJson<{
      code: number;
      data: { status: string; fileName: string };
    }>(baseUrl, '/api/monitoring/points/export', {
      headers: {
        'x-user-role': 'INTEGRATION_ENGINEER',
        'x-user-ref': 'engineer-1',
      },
    });

    expect(exported.status).toBe(200);
    expect(exported.body.data.status).toBe('placeholder');

    const imported = await requestJson<{
      code: number;
      data: { status: string; acceptedFileName: string };
    }>(baseUrl, '/api/monitoring/points/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': 'SYSTEM_ADMIN',
        'x-user-ref': 'admin-1',
      },
      body: JSON.stringify({ fileName: 'monitoring-points.xlsx' }),
    });

    expect(imported.status).toBe(201);
    expect(imported.body.data.acceptedFileName).toBe('monitoring-points.xlsx');

    const deleted = await requestJson<{
      code: number;
      data: { status: string; deletedAt: string };
    }>(baseUrl, `/api/monitoring/points/${created.body.data.id}`, {
      method: 'DELETE',
      headers: {
        'x-user-role': 'SYSTEM_ADMIN',
        'x-user-ref': 'admin-1',
      },
    });

    expect(deleted.status).toBe(200);
    expect(deleted.body.data.status).toBe('DELETED');
    expect(deleted.body.data.deletedAt).toEqual(expect.any(String));
  });

  it('blocks deleting points that are still referenced by active rules', async () => {
    await app.close();

    process.env.MONITORING_POINTS_DB_FILE = createDatabaseFile({
      monitoringPoints: [
        {
          id: 'point-001',
          code: 'TMP-001',
          name: 'reaction vessel temperature',
          metricKey: 'temperature',
          sourceAddress: 'opc.tcp://r102/temp',
          adapterConnectionId: 'adapter-mock-01',
          status: 'ACTIVE',
          enabled: true,
          metadata: {},
          createdAt: fixedNow.toISOString(),
          updatedAt: fixedNow.toISOString(),
          deletedAt: null,
        },
      ],
      alarmRules: [
        {
          id: 'rule-001',
          code: 'RULE-001',
          name: 'temperature high',
          monitoringPointId: 'point-001',
          status: 'ACTIVE',
        },
      ],
    });

    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
    baseUrl = await app.getUrl();

    const response = await requestJson<{ statusCode: number; message: string }>(
      baseUrl,
      '/api/monitoring/points/point-001',
      {
        method: 'DELETE',
        headers: {
          'x-user-role': 'SYSTEM_ADMIN',
          'x-user-ref': 'admin-1',
        },
      },
    );

    expect(response.status).toBe(409);
    expect(response.body.message).toContain('referenced by active rules');
  });
});
