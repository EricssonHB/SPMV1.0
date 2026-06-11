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

function createMonitoringPointsFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-telemetry-e2e-points-'));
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
            createdAt: '2026-06-10T04:00:00.000Z',
            updatedAt: '2026-06-10T04:00:00.000Z',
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
  const directory = mkdtempSync(join(tmpdir(), 'psm-telemetry-e2e-store-'));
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

describe('telemetry flow', () => {
  let app: INestApplication;
  let baseUrl: string;
  const originalEnvironment = { ...process.env };

  beforeEach(async () => {
    jest.resetModules();
    Object.assign(process.env, validEnvironment);
    process.env.MONITORING_POINTS_DB_FILE = createMonitoringPointsFile();
    process.env.TELEMETRY_DB_FILE = createTelemetryFile();

    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
    baseUrl = await app.getUrl();
  });

  afterEach(async () => {
    await app?.close();
    for (const name of Object.keys(process.env)) {
      if (!(name in originalEnvironment)) {
        delete process.env[name];
      }
    }
    Object.assign(process.env, originalEnvironment);
  });

  it('ingests mock-source telemetry and exposes latest value plus realtime events', async () => {
    const ingested = await requestJson<{
      code: number;
      data: {
        ingestedCount: number;
        queuedCount: number;
      };
    }>(baseUrl, '/api/monitoring/telemetry/ingest/mock?tick=0', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        connectionId: 'adapter-mock-01',
        seed: 'reactor-demo',
      }),
    });

    expect(ingested.status).toBe(200);
    expect(ingested.body.data.ingestedCount).toBe(1);
    expect(ingested.body.data.queuedCount).toBe(1);

    const latest = await requestJson<{
      code: number;
      data: {
        pointCode: string;
        value: number;
        communicationStatus: string;
      };
    }>(baseUrl, '/api/monitoring/telemetry/latest/TMP-001');

    expect(latest.status).toBe(200);
    expect(latest.body.data).toEqual(
      expect.objectContaining({
        pointCode: 'TMP-001',
        value: expect.any(Number),
        communicationStatus: 'ONLINE',
      }),
    );

    const events = await requestJson<{
      code: number;
      data: Array<{ event: string; payload: { pointCode: string } }>;
    }>(baseUrl, '/api/monitoring/realtime/events/area/AREA-01');

    expect(events.status).toBe(200);
    expect(events.body.data[0]).toEqual(
      expect.objectContaining({
        event: 'telemetry.updated',
        payload: expect.objectContaining({
          pointCode: 'TMP-001',
        }),
      }),
    );
  });

  it('does not queue duplicate or bad-quality telemetry twice', async () => {
    const duplicateMessage = {
      adapterType: 'mock',
      messageId: 'mock:adapter-mock-01:TMP-001:0',
      idempotencyKey: 'mock:adapter-mock-01:TMP-001:0',
      pointCode: 'TMP-001',
      metricKey: 'temperature',
      occurredAt: '2026-06-10T04:00:00.000Z',
      quality: 'GOOD',
      sourceAddress: 'mock://reactor/r102/temperature',
      unit: 'C',
      value: 42.5,
      attributes: { tick: 0 },
    };

    await requestJson(baseUrl, '/api/monitoring/telemetry/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [duplicateMessage, duplicateMessage] }),
    });

    const badQuality = await requestJson<{
      code: number;
      data: { ingestedCount: number; queuedCount: number };
    }>(baseUrl, '/api/monitoring/telemetry/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          {
            ...duplicateMessage,
            messageId: 'mock:adapter-mock-01:TMP-001:1',
            idempotencyKey: 'mock:adapter-mock-01:TMP-001:1',
            quality: 'BAD',
            value: 999,
          },
        ],
      }),
    });

    expect(badQuality.status).toBe(200);
    expect(badQuality.body.data.ingestedCount).toBe(1);
    expect(badQuality.body.data.queuedCount).toBe(0);
  });
});
