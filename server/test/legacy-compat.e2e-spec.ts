import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const seedMasterData = readFileSync(
  join(process.cwd(), 'src', 'data', 'masterData.json'),
  'utf8',
);

function restoreEnvironment(): void {
  for (const name of Object.keys(process.env)) {
    if (!(name in originalEnvironment)) {
      delete process.env[name];
    }
  }

  Object.assign(process.env, originalEnvironment);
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

describe('legacy compatibility endpoints', () => {
  let app: INestApplication;
  let baseUrl: string;
  let tempDirectory: string;
  let masterDataPath: string;

  beforeEach(async () => {
    jest.resetModules();
    Object.assign(process.env, validEnvironment);
    tempDirectory = mkdtempSync(join(tmpdir(), 'psm-legacy-compat-'));
    masterDataPath = join(tempDirectory, 'masterData.json');
    writeFileSync(masterDataPath, seedMasterData, 'utf8');
    process.env.MASTER_DATA_FILE = masterDataPath;

    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    app = moduleRef.createNestApplication();
    await app.listen(0);
    baseUrl = await app.getUrl();
  });

  afterEach(async () => {
    await app?.close();
    if (tempDirectory) {
      rmSync(tempDirectory, { force: true, recursive: true });
    }
    restoreEnvironment();
  });

  it('returns login payload compatible with the existing frontend contract', async () => {
    const response = await requestJson<{
      code: number;
      message: string;
      data: {
        userName: string;
        roles: string[];
        accessToken: string;
        refreshToken: string;
      };
    }>(baseUrl, '/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName: 'super' }),
    });

    expect(response.status).toBe(200);
    expect(response.body.code).toBe(200);
    expect(response.body.message).toBe('success');
    expect(response.body.data.userName).toBe('super');
    expect(response.body.data.roles).toEqual(['super']);
    expect(response.body.data.accessToken).toEqual(expect.stringContaining('dev-access-token-'));
    expect(response.body.data.refreshToken).toEqual(expect.stringContaining('dev-refresh-token-'));
  });

  it('refreshes the dev token pair through /updateToken', async () => {
    const response = await requestJson<{
      code: number;
      data: { accessToken: string; refreshToken: string };
    }>(baseUrl, '/updateToken', {
      method: 'POST',
    });

    expect(response.status).toBe(200);
    expect(response.body.code).toBe(200);
    expect(response.body.data.accessToken).toEqual(expect.stringContaining('dev-access-token-'));
    expect(response.body.data.refreshToken).toEqual(expect.stringContaining('dev-refresh-token-'));
  });

  it('returns the safety overview dashboard payload', async () => {
    const response = await requestJson<{
      code: number;
      data: {
        metrics: Array<{ label: string; value: number }>;
        activeAlarms: Array<{ id: string }>;
      };
    }>(baseUrl, '/safety/overview');

    expect(response.status).toBe(200);
    expect(response.body.code).toBe(200);
    expect(response.body.data.metrics.length).toBeGreaterThan(0);
    expect(response.body.data.activeAlarms.length).toBeGreaterThan(0);
  });

  it('returns empty dynamic routes for the current frontend bootstrap path', async () => {
    const response = await requestJson<{
      code: number;
      data: unknown[];
    }>(baseUrl, '/getUserRoutes');

    expect(response.status).toBe(200);
    expect(response.body.code).toBe(200);
    expect(response.body.data).toEqual([]);
  });

  it('returns dictionary, role, and user lookup payloads used by legacy pages', async () => {
    const [dictResponse, roleResponse, userResponse] = await Promise.all([
      requestJson<{
        code: number;
        data: Array<{ code: string; label: string }>;
      }>(baseUrl, '/dict/list?code=status'),
      requestJson<{
        code: number;
        data: Array<{ roleCode: string; roleName: string }>;
      }>(baseUrl, '/role/list'),
      requestJson<{
        code: number;
        data: {
          total: number;
          records: Array<{ userName: string; role: string }>;
        };
      }>(baseUrl, '/userPage'),
    ]);

    expect(dictResponse.status).toBe(200);
    expect(dictResponse.body.data.length).toBeGreaterThan(0);
    expect(roleResponse.status).toBe(200);
    expect(roleResponse.body.data[0]).toEqual(
      expect.objectContaining({
        roleCode: expect.any(String),
        roleName: expect.any(String),
      }),
    );
    expect(userResponse.status).toBe(200);
    expect(userResponse.body.data.total).toBeGreaterThan(0);
    expect(userResponse.body.data.records[0]).toEqual(
      expect.objectContaining({
        userName: expect.any(String),
        role: expect.any(String),
      }),
    );
  });

  it('returns paginated master data records for frontend tables', async () => {
    const response = await requestJson<{
      code: number;
      data: {
        page: number;
        pageSize: number;
        total: number;
        records: Array<{ id: number; code: string; name: string }>;
        summary: { enabled: number; disabled: number; warning: number };
      };
    }>(baseUrl, '/master-data/factories?page=1&pageSize=10');

    expect(response.status).toBe(200);
    expect(response.body.code).toBe(200);
    expect(response.body.data.page).toBe(1);
    expect(response.body.data.pageSize).toBe(10);
    expect(response.body.data.total).toBeGreaterThan(0);
    expect(response.body.data.records[0]).toEqual(
      expect.objectContaining({
        code: expect.any(String),
        id: expect.any(Number),
        name: expect.any(String),
      }),
    );
    expect(response.body.data.summary).toEqual(
      expect.objectContaining({
        enabled: expect.any(Number),
        disabled: expect.any(Number),
        warning: expect.any(Number),
      }),
    );
  });

  it('supports master-data create, update, status switch, and delete flows', async () => {
    const created = await requestJson<{
      code: number;
      data: { id: number; code: string; name: string; status: string };
    }>(baseUrl, '/master-data/factories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '测试厂区',
        enterprise: '华东化工',
      }),
    });

    expect(created.status).toBe(200);
    expect(created.body.code).toBe(200);
    expect(created.body.data.name).toBe('测试厂区');
    expect(created.body.data.code).toEqual(expect.stringContaining('PLT-'));

    const updated = await requestJson<{
      code: number;
      data: { id: number; name: string; manager: string };
    }>(baseUrl, `/master-data/factories/${created.body.data.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '测试厂区-更新',
        manager: '李工',
      }),
    });

    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('测试厂区-更新');
    expect(updated.body.data.manager).toBe('李工');

    const statusUpdated = await requestJson<{
      code: number;
      data: { id: number; status: string };
    }>(baseUrl, `/master-data/factories/${created.body.data.id}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: '禁用',
      }),
    });

    expect(statusUpdated.status).toBe(200);
    expect(statusUpdated.body.data.status).toBe('禁用');

    const deleted = await requestJson<{
      code: number;
      data: null;
    }>(baseUrl, `/master-data/factories/${created.body.data.id}`, {
      method: 'DELETE',
    });

    expect(deleted.status).toBe(200);
    expect(deleted.body.code).toBe(200);
    expect(deleted.body.data).toBeNull();
  });
});
