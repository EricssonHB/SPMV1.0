import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { RealtimeService } from '../realtime/realtime.service.js';
import { AlarmService } from './alarm.service.js';

const fixedNow = new Date('2026-06-10T06:00:00.000Z');

function createAlarmStoreFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-alarms-store-'));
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

function createMasterDataFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-alarms-master-data-'));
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

function triggerInput(overrides?: Record<string, unknown>) {
  return {
    fingerprint: 'rule-001:point-001',
    sourceType: 'DEVICE',
    sourceObjectId: 'point-001',
    sourceObjectCode: 'EQ-001',
    ruleId: 'rule-001',
    ruleCode: 'RULE-001',
    ruleVersionId: 'rule-version-001',
    severity: 'HIGH',
    title: 'Temperature High',
    message: 'Reaction vessel temperature exceeded threshold',
    occurredAt: '2026-06-10T06:00:00.000Z',
    payload: {
      pointCode: 'TMP-001',
      value: 90,
    },
    evaluation: {
      matched: true,
      triggered: true,
      recovered: false,
      suppressed: false,
      windowState: {},
    },
    escalation: {
      repeatCountThreshold: 3,
      targetSeverity: 'CRITICAL',
    },
    ...overrides,
  };
}

describe('AlarmService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(fixedNow);
    process.env.ALARMS_DB_FILE = createAlarmStoreFile();
    process.env.MASTER_DATA_DB_FILE = createMasterDataFile();
  });

  afterEach(() => {
    jest.useRealTimers();
    delete process.env.ALARMS_DB_FILE;
    delete process.env.MASTER_DATA_DB_FILE;
  });

  it('deduplicates active alarms by fingerprint and increments repeat count on repeated triggers', async () => {
    const realtime = new RealtimeService();
    const service = new AlarmService(realtime);

    await service.processRuleEvaluation(triggerInput());
    await service.processRuleEvaluation(
      triggerInput({
        occurredAt: '2026-06-10T06:00:10.000Z',
        payload: {
          pointCode: 'TMP-001',
          value: 91,
        },
      }),
    );

    const store = await service.readStoreForTests();

    expect(store.alarms).toHaveLength(1);
    expect(store.alarms[0]).toEqual(
      expect.objectContaining({
        fingerprint: 'rule-001:point-001',
        status: 'ACTIVE',
        repeatCount: 2,
      }),
    );
    expect(store.occurrences).toHaveLength(2);
  });

  it('escalates severity after repeated occurrences reach the configured threshold', async () => {
    const realtime = new RealtimeService();
    const service = new AlarmService(realtime);

    await service.processRuleEvaluation(triggerInput());
    await service.processRuleEvaluation(
      triggerInput({ occurredAt: '2026-06-10T06:00:10.000Z' }),
    );
    await service.processRuleEvaluation(
      triggerInput({ occurredAt: '2026-06-10T06:00:20.000Z' }),
    );

    const store = await service.readStoreForTests();

    expect(store.alarms[0]).toEqual(
      expect.objectContaining({
        severity: 'CRITICAL',
        repeatCount: 3,
      }),
    );
    expect(store.alarms[0].escalationHistory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetSeverity: 'CRITICAL',
        }),
      ]),
    );
  });

  it('marks active alarms recovered when the evaluation result enters recovery', async () => {
    const realtime = new RealtimeService();
    const service = new AlarmService(realtime);

    await service.processRuleEvaluation(triggerInput());
    await service.processRuleEvaluation(
      triggerInput({
        occurredAt: '2026-06-10T06:01:00.000Z',
        evaluation: {
          matched: false,
          triggered: false,
          recovered: true,
          suppressed: false,
          windowState: {},
        },
      }),
    );

    const store = await service.readStoreForTests();

    expect(store.alarms[0]).toEqual(
      expect.objectContaining({
        status: 'RECOVERED',
        recoveredAt: '2026-06-10T06:01:00.000Z',
      }),
    );
    expect(realtime.readChannel('alarm:all')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: 'alarm.recovered',
        }),
      ]),
    );
  });

  it('records suppressed occurrences without opening an active alarm', async () => {
    const realtime = new RealtimeService();
    const service = new AlarmService(realtime);

    await service.processRuleEvaluation(
      triggerInput({
        evaluation: {
          matched: true,
          triggered: false,
          recovered: false,
          suppressed: true,
          suppressionReason: 'maintenance window active',
          windowState: {},
        },
      }),
    );

    const store = await service.readStoreForTests();

    expect(store.alarms).toHaveLength(0);
    expect(store.occurrences[0]).toEqual(
      expect.objectContaining({
        status: 'SUPPRESSED',
        suppressionReason: 'maintenance window active',
      }),
    );
    expect(realtime.readChannel('alarm:all')).toEqual([]);
  });

  it('returns equipment archive fields for device alarms', async () => {
    const realtime = new RealtimeService();
    const service = new AlarmService(realtime);

    await service.processRuleEvaluation(triggerInput());

    const result = await service.listAlarms({ sourceType: 'DEVICE', page: '1', pageSize: '10' });

    expect(result.records[0]).toEqual(
      expect.objectContaining({
        sourceObjectCode: 'EQ-001',
        deviceName: '1#反应釜',
        buildingName: 'A1反应工房',
        deviceType: '反应设备',
      }),
    );
  });
});
