import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AlarmService } from '../alarms/alarm.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { DisposalService } from './disposal.service.js';

const fixedNow = new Date('2026-06-10T08:00:00.000Z');

function createAlarmStoreFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-disposals-alarms-'));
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
            repeatCount: 2,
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

function createDisposalStoreFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-disposals-store-'));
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

describe('DisposalService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(fixedNow);
    process.env.ALARMS_DB_FILE = createAlarmStoreFile();
    process.env.DISPOSALS_DB_FILE = createDisposalStoreFile();
  });

  afterEach(() => {
    jest.useRealTimers();
    delete process.env.ALARMS_DB_FILE;
    delete process.env.DISPOSALS_DB_FILE;
  });

  it('creates immutable disposal records and marks the alarm disposed', async () => {
    const realtime = new RealtimeService();
    const alarmService = new AlarmService(realtime);
    const service = new DisposalService(realtime, alarmService);

    const record = await service.disposeAlarm(
      'alarm-001',
      {
        action: 'START_EMERGENCY_RESPONSE',
      },
      {
        actorRef: 'duty-operator-1',
        requestId: 'req-001',
      },
    );

    expect(record).toEqual(
      expect.objectContaining({
        alarmId: 'alarm-001',
        action: 'START_EMERGENCY_RESPONSE',
        status: 'COMPLETED',
        actorRef: 'duty-operator-1',
      }),
    );

    const pending = await service.listPendingDisposals();
    expect(pending.total).toBe(0);

    const completed = await service.listCompletedDisposals();
    expect(completed.total).toBe(1);

    const alarmsStore = await service.readAlarmStoreForTests();
    expect(alarmsStore.alarms[0]).toEqual(
      expect.objectContaining({
        status: 'DISPOSED',
        disposalStatus: 'COMPLETED',
      }),
    );

    expect(realtime.readChannel('alarm:all')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: 'alarm.disposed',
        }),
      ]),
    );
  });

  it('requires a reason for ACKNOWLEDGE_ONLY and blocks repeated disposal on the same alarm', async () => {
    const realtime = new RealtimeService();
    const alarmService = new AlarmService(realtime);
    const service = new DisposalService(realtime, alarmService);

    await expect(
      service.disposeAlarm(
        'alarm-001',
        {
          action: 'ACKNOWLEDGE_ONLY',
        },
        {
          actorRef: 'duty-operator-1',
        },
      ),
    ).rejects.toThrow('reason is required');

    await service.disposeAlarm(
      'alarm-001',
      {
        action: 'ACKNOWLEDGE_ONLY',
        reason: 'investigated and accepted',
      },
      {
        actorRef: 'duty-operator-1',
      },
    );

    await expect(
      service.disposeAlarm(
        'alarm-001',
        {
          action: 'START_EMERGENCY_RESPONSE',
        },
        {
          actorRef: 'duty-operator-2',
        },
      ),
    ).rejects.toThrow('already disposed');
  });
});
