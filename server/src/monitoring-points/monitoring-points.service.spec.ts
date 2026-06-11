import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MonitoringPointsService } from './monitoring-points.service.js';

const fixedNow = new Date('2026-06-10T03:00:00.000Z');

function createDatabaseFile(seed?: Record<string, unknown>) {
  const directory = mkdtempSync(join(tmpdir(), 'psm-monitoring-points-service-'));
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

describe('MonitoringPointsService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(fixedNow);
  });

  afterEach(() => {
    jest.useRealTimers();
    delete process.env.MONITORING_POINTS_DB_FILE;
  });

  it('creates a monitoring point and rejects duplicate point codes', async () => {
    process.env.MONITORING_POINTS_DB_FILE = createDatabaseFile();
    const service = new MonitoringPointsService();

    const created = await service.createPoint(
      {
        code: 'TMP-001',
        name: '反应釜温度',
        metricKey: 'temperature',
        sourceAddress: 'opc.tcp://r102/temp',
        adapterConnectionId: 'adapter-mock-01',
      },
      { actorRef: 'system-admin' },
    );

    expect(created.code).toBe('TMP-001');
    expect(created.status).toBe('ACTIVE');
    expect(created.enabled).toBe(true);

    await expect(
      service.createPoint(
        {
          code: 'TMP-001',
          name: '重复编号',
          metricKey: 'temperature',
          sourceAddress: 'opc.tcp://r102/temp-2',
          adapterConnectionId: 'adapter-mock-01',
        },
        { actorRef: 'system-admin' },
      ),
    ).rejects.toThrow('Monitoring point code already exists');
  });

  it('soft deletes points, toggles status, and blocks deletion when active rules still reference the point', async () => {
    process.env.MONITORING_POINTS_DB_FILE = createDatabaseFile({
      monitoringPoints: [
        {
          id: 'point-001',
          code: 'TMP-001',
          name: '反应釜温度',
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
    });
    const service = new MonitoringPointsService();

    const disabled = await service.updatePointStatus(
      'point-001',
      { enabled: false },
      { actorRef: 'integration-engineer' },
    );

    expect(disabled.enabled).toBe(false);
    expect(disabled.status).toBe('INACTIVE');

    await service.updatePointStatus(
      'point-001',
      { enabled: true },
      { actorRef: 'integration-engineer' },
    );

    process.env.MONITORING_POINTS_DB_FILE = createDatabaseFile({
      monitoringPoints: [
        {
          id: 'point-001',
          code: 'TMP-001',
          name: '反应釜温度',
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
          name: '温度超限',
          monitoringPointId: 'point-001',
          status: 'ACTIVE',
        },
      ],
    });
    const guardedService = new MonitoringPointsService();

    await expect(
      guardedService.deletePoint('point-001', { actorRef: 'system-admin' }),
    ).rejects.toThrow('Monitoring point is still referenced by active rules');

    process.env.MONITORING_POINTS_DB_FILE = createDatabaseFile({
      monitoringPoints: [
        {
          id: 'point-001',
          code: 'TMP-001',
          name: '反应釜温度',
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
          name: '温度超限',
          monitoringPointId: 'point-001',
          status: 'DRAFT',
        },
      ],
    });
    const deletableService = new MonitoringPointsService();
    const deleted = await deletableService.deletePoint('point-001', {
      actorRef: 'system-admin',
    });

    expect(deleted.status).toBe('DELETED');
    expect(deleted.deletedAt).toBe(fixedNow.toISOString());
  });

  it('records audit logs for mutating operations and returns preview payloads and placeholder import-export metadata', async () => {
    process.env.MONITORING_POINTS_DB_FILE = createDatabaseFile({
      monitoringPoints: [
        {
          id: 'point-001',
          code: 'TMP-001',
          name: '反应釜温度',
          metricKey: 'temperature',
          sourceAddress: 'opc.tcp://r102/temp',
          adapterConnectionId: 'adapter-mock-01',
          status: 'ACTIVE',
          enabled: true,
          metadata: { precision: 2 },
          createdAt: fixedNow.toISOString(),
          updatedAt: fixedNow.toISOString(),
          deletedAt: null,
        },
      ],
    });
    const service = new MonitoringPointsService();

    await service.updatePoint(
      'point-001',
      {
        name: '反应釜温度-更新',
        roomCode: 'ROOM-01',
      },
      { actorRef: 'system-admin', requestId: 'req-001' },
    );

    const auditLogs = await service.listAuditLogs();
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0]).toEqual(
      expect.objectContaining({
        actorRef: 'system-admin',
        action: 'monitoring-point.updated',
        resourceType: 'MonitoringPoint',
        resourceId: 'point-001',
        requestId: 'req-001',
      }),
    );

    const preview = await service.previewPoint('point-001');
    expect(preview.pointCode).toBe('TMP-001');
    expect(preview.sample.messageId).toEqual(expect.stringContaining('preview-point-001'));
    expect(preview.sample.metricKey).toBe('temperature');

    const exported = await service.exportPoints();
    expect(exported.fileName).toBe('monitoring-points-template.csv');
    expect(exported.status).toBe('placeholder');

    const imported = await service.importPoints({ fileName: 'points.xlsx' });
    expect(imported.status).toBe('placeholder');
    expect(imported.acceptedFileName).toBe('points.xlsx');
  });
});
