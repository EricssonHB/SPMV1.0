import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AlarmService } from '../alarms/alarm.service.js';
import { MonitoringPointsService } from '../monitoring-points/monitoring-points.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { RulesService } from '../rule-engine/rules.service.js';
import { TelemetryService } from '../telemetry/telemetry.service.js';
import { MonitoringTestingService } from './monitoring-testing.service.js';

const fixedNow = new Date('2026-06-11T08:00:00.000Z');

function writeJsonFile(prefix: string, fileName: string, data: unknown) {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  const file = join(directory, fileName);
  writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  return file;
}

function createMasterDataFile() {
  return writeJsonFile('psm-monitoring-testing-master-', 'masterData.json', {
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
  });
}

function createMonitoringPointsFile() {
  return writeJsonFile('psm-monitoring-testing-points-', 'monitoring-points-db.json', {
    adapterConnections: [
      {
        id: 'adapter-mock-testing',
        code: 'ADP-MOCK-TEST',
        name: 'Mock Testing Adapter',
        type: 'mock',
        enabled: true,
        status: 'ACTIVE',
      },
    ],
    monitoringPoints: [],
    alarmRules: [],
    auditLogs: [],
  });
}

function createTelemetryFile() {
  return writeJsonFile('psm-monitoring-testing-telemetry-', 'telemetry-db.json', {
    telemetrySamples: [],
    latestValues: {},
    queuedEvaluations: [],
  });
}

function createAlarmStoreFile() {
  return writeJsonFile('psm-monitoring-testing-alarms-', 'alarms-db.json', {
    alarms: [],
    occurrences: [],
    ruleWindows: {},
  });
}

function createRulesFile() {
  return writeJsonFile('psm-monitoring-testing-rules-', 'rules-db.json', {
    rules: [],
    ruleVersions: [],
    auditLogs: [],
  });
}

describe('MonitoringTestingService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(fixedNow);
    process.env.MASTER_DATA_DB_FILE = createMasterDataFile();
    process.env.MONITORING_POINTS_DB_FILE = createMonitoringPointsFile();
    process.env.TELEMETRY_DB_FILE = createTelemetryFile();
    process.env.ALARMS_DB_FILE = createAlarmStoreFile();
    process.env.RULES_DB_FILE = createRulesFile();
  });

  afterEach(() => {
    jest.useRealTimers();
    delete process.env.MASTER_DATA_DB_FILE;
    delete process.env.MONITORING_POINTS_DB_FILE;
    delete process.env.TELEMETRY_DB_FILE;
    delete process.env.ALARMS_DB_FILE;
    delete process.env.RULES_DB_FILE;
  });

  it('bootstraps monitoring points from equipment archive', async () => {
    const realtime = new RealtimeService();
    const monitoringPointsService = new MonitoringPointsService();
    const rulesService = new RulesService();
    const alarmService = new AlarmService(realtime);
    const telemetryService = new TelemetryService(realtime, undefined, rulesService, alarmService);
    const service = new MonitoringTestingService(
      monitoringPointsService,
      telemetryService,
      rulesService,
      alarmService,
    );

    const result = await service.bootstrap({
      deviceCodes: ['EQ-001'],
      overwrite: false,
      createRules: false,
      seedAlarms: false,
    });

    expect(result).toEqual(
      expect.objectContaining({
        initializedDeviceCount: 1,
        createdPointCount: 5,
      }),
    );

    const points = await monitoringPointsService.listPoints({ page: '1', pageSize: '20' });
    expect(points.records.filter((point) => point.deviceCode === 'EQ-001')).toHaveLength(5);
  });

  it('does not duplicate test points when overwrite is false and rebuilds when overwrite is true', async () => {
    const realtime = new RealtimeService();
    const monitoringPointsService = new MonitoringPointsService();
    const rulesService = new RulesService();
    const alarmService = new AlarmService(realtime);
    const telemetryService = new TelemetryService(realtime, undefined, rulesService, alarmService);
    const service = new MonitoringTestingService(
      monitoringPointsService,
      telemetryService,
      rulesService,
      alarmService,
    );

    await service.bootstrap({ deviceCodes: ['EQ-001'], overwrite: false, createRules: false });
    await service.bootstrap({ deviceCodes: ['EQ-001'], overwrite: false, createRules: false });

    let points = await monitoringPointsService.listPoints({ page: '1', pageSize: '50' });
    expect(points.records.filter((point) => point.deviceCode === 'EQ-001')).toHaveLength(5);

    await service.bootstrap({ deviceCodes: ['EQ-001'], overwrite: true, createRules: false });
    points = await monitoringPointsService.listPoints({ page: '1', pageSize: '50' });
    expect(points.records.filter((point) => point.deviceCode === 'EQ-001')).toHaveLength(5);
  });

  it('pushes telemetry by device metric and updates latest values', async () => {
    const realtime = new RealtimeService();
    const monitoringPointsService = new MonitoringPointsService();
    const rulesService = new RulesService();
    const alarmService = new AlarmService(realtime);
    const telemetryService = new TelemetryService(realtime, undefined, rulesService, alarmService);
    const service = new MonitoringTestingService(
      monitoringPointsService,
      telemetryService,
      rulesService,
      alarmService,
    );

    await service.bootstrap({ deviceCodes: ['EQ-001'], overwrite: false, createRules: false });

    const result = await service.pushTelemetry({
      deviceCode: 'EQ-001',
      mode: 'WARNING',
      metrics: [
        { metricType: 'temperature', value: 128.6 },
        { metricType: 'pressure', value: 1.92 },
      ],
    });

    expect(result.ingestedCount).toBe(2);
    expect(await telemetryService.getLatestByPointCode('TEST-EQ-001-TEMP')).toEqual(
      expect.objectContaining({ value: 128.6 }),
    );
    expect(await telemetryService.getLatestByPointCode('TEST-EQ-001-PRESS')).toEqual(
      expect.objectContaining({ value: 1.92 }),
    );
  });

  it('pushes a scenario that creates and then recovers a device alarm', async () => {
    const realtime = new RealtimeService();
    const monitoringPointsService = new MonitoringPointsService();
    const rulesService = new RulesService();
    const alarmService = new AlarmService(realtime);
    const telemetryService = new TelemetryService(realtime, undefined, rulesService, alarmService);
    const service = new MonitoringTestingService(
      monitoringPointsService,
      telemetryService,
      rulesService,
      alarmService,
    );

    await service.bootstrap({ deviceCodes: ['EQ-001'], overwrite: false, createRules: true });

    await service.pushScenario({ deviceCode: 'EQ-001', scenarioCode: 'device-overheat' });
    let alarms = await alarmService.listAlarms({ sourceType: 'DEVICE', page: '1', pageSize: '20' });
    expect(alarms.records[0]).toEqual(expect.objectContaining({ status: 'ACTIVE' }));

    await service.pushScenario({ deviceCode: 'EQ-001', scenarioCode: 'device-normal' });
    alarms = await alarmService.listAlarms({ sourceType: 'DEVICE', page: '1', pageSize: '20' });
    expect(alarms.records[0]).toEqual(expect.objectContaining({ status: 'RECOVERED' }));
  });
});
