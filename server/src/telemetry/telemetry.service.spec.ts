import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { RealtimeService } from '../realtime/realtime.service.js';
import type { NormalizedTelemetry } from '../integrations/contracts/monitoring-adapter.js';
import { TelemetryService } from './telemetry.service.js';

const fixedNow = new Date('2026-06-10T04:00:00.000Z');

function createMonitoringPointsFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-telemetry-points-'));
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
            deviceCode: 'EQ-001',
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

function createMasterDataFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-master-data-'));
  const file = join(directory, 'masterData.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        equipment: [
          {
            id: 1,
            code: 'EQ-001',
            name: '1#反应釜',
            deviceType: '反应设备',
            modelName: 'RX-9000',
            buildingName: 'A1反应工房',
            manager: '张三',
            status: '运行',
          },
        ],
      },
      null,
      2,
    ),
    'utf8',
  );
  return file;
}

function createTelemetryFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-telemetry-store-'));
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

function sample(overrides?: Partial<NormalizedTelemetry>): NormalizedTelemetry {
  return {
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
    attributes: {
      tick: 0,
    },
    ...overrides,
  };
}

describe('TelemetryService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(fixedNow);
    process.env.MONITORING_POINTS_DB_FILE = createMonitoringPointsFile();
    process.env.TELEMETRY_DB_FILE = createTelemetryFile();
    process.env.MASTER_DATA_DB_FILE = createMasterDataFile();
  });

  afterEach(() => {
    jest.useRealTimers();
    delete process.env.MONITORING_POINTS_DB_FILE;
    delete process.env.TELEMETRY_DB_FILE;
    delete process.env.MASTER_DATA_DB_FILE;
  });

  it('writes a normalized sample only once for duplicate idempotency keys', async () => {
    const realtime = new RealtimeService();
    const service = new TelemetryService(realtime);

    await service.ingest(sample());
    await service.ingest(sample());

    const store = await service.readStoreForTests();

    expect(store.telemetrySamples).toHaveLength(1);
    expect(store.telemetrySamples[0]).toEqual(
      expect.objectContaining({
        pointCode: 'TMP-001',
        idempotencyKey: 'mock:adapter-mock-01:TMP-001:0',
      }),
    );
  });

  it('skips rule-queue writes for bad-quality samples while still updating latest communication status', async () => {
    const realtime = new RealtimeService();
    const service = new TelemetryService(realtime);

    await service.ingest(
      sample({
        messageId: 'mock:adapter-mock-01:TMP-001:1',
        idempotencyKey: 'mock:adapter-mock-01:TMP-001:1',
        quality: 'BAD',
        value: 999,
      }),
    );

    const store = await service.readStoreForTests();

    expect(store.telemetrySamples).toHaveLength(1);
    expect(store.queuedEvaluations).toHaveLength(0);
    expect(store.latestValues['TMP-001']).toEqual(
      expect.objectContaining({
        communicationStatus: 'ONLINE',
        quality: 'BAD',
        value: 999,
      }),
    );
  });

  it('updates latest value cache and publishes telemetry.updated events to area and room channels', async () => {
    const realtime = new RealtimeService();
    const service = new TelemetryService(realtime);

    await service.ingest(
      sample({
        messageId: 'mock:adapter-mock-01:TMP-001:2',
        idempotencyKey: 'mock:adapter-mock-01:TMP-001:2',
        value: 55.2,
      }),
    );

    const latest = await service.getLatestByPointCode('TMP-001');
    expect(latest).toEqual(
      expect.objectContaining({
        pointCode: 'TMP-001',
        value: 55.2,
        areaCode: 'AREA-01',
        roomCode: 'ROOM-01',
      }),
    );

    const areaEvents = realtime.readChannel('area:AREA-01');
    const roomEvents = realtime.readChannel('room:ROOM-01');

    expect(areaEvents[0]).toEqual(
      expect.objectContaining({
        event: 'telemetry.updated',
        payload: expect.objectContaining({
          pointCode: 'TMP-001',
          value: 55.2,
        }),
      }),
    );
    expect(roomEvents[0]).toEqual(
      expect.objectContaining({
        event: 'telemetry.updated',
      }),
    );
  });

  it('enriches device runtime records with equipment archive fields', async () => {
    const realtime = new RealtimeService();
    const service = new TelemetryService(realtime);

    await service.ingest(
      sample({
        messageId: 'mock:adapter-mock-01:TMP-001:3',
        idempotencyKey: 'mock:adapter-mock-01:TMP-001:3',
        value: 61.3,
      }),
    );

    const result = await service.listDeviceRuntime({ page: '1', pageSize: '10' });

    expect(result.records[0]).toEqual(
      expect.objectContaining({
        deviceCode: 'EQ-001',
        deviceName: '1#反应釜',
        deviceType: '反应设备',
        modelName: 'RX-9000',
        buildingName: 'A1反应工房',
        manager: '张三',
        deviceArchiveStatus: '运行',
      }),
    );
  });
});
