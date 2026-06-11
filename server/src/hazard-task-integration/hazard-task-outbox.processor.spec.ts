import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AlarmService } from '../alarms/alarm.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { DisposalService } from '../disposals/disposal.service.js';
import { HazardTaskIntegrationService } from './hazard-task-integration.service.js';
import { MockHazardInspectionTaskPort } from './hazard-task-port.mock.js';
import { HazardTaskOutboxProcessor } from './hazard-task-outbox.processor.js';

const fixedNow = new Date('2026-06-10T09:00:00.000Z');

function createOutboxFile(seed?: Record<string, unknown>) {
  const directory = mkdtempSync(join(tmpdir(), 'psm-outbox-store-'));
  const file = join(directory, 'hazard-outbox-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        outboxRecords: [],
        ...seed,
      },
      null,
      2,
    ),
    'utf8',
  );
  return file;
}

function createDisposalsFile(seed?: Record<string, unknown>) {
  const directory = mkdtempSync(join(tmpdir(), 'psm-outbox-disposals-'));
  const file = join(directory, 'disposals-db.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        disposalRecords: [
          {
            id: 'disposal-001',
            alarmId: 'alarm-001',
            action: 'CREATE_HAZARD_TASK',
            status: 'PENDING',
            reason: 'requires investigation',
            actorRef: 'safety-1',
            requestId: 'req-001',
            ipAddress: null,
            hazardTaskId: null,
            hazardTaskCode: null,
            hazardTaskUrl: null,
            createdAt: fixedNow.toISOString(),
          },
        ],
        auditLogs: [],
        ...seed,
      },
      null,
      2,
    ),
    'utf8',
  );
  return file;
}

function createAlarmStoreFile() {
  const directory = mkdtempSync(join(tmpdir(), 'psm-outbox-alarms-'));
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
            status: 'DISPOSED',
            repeatCount: 1,
            firstOccurredAt: fixedNow.toISOString(),
            lastOccurredAt: fixedNow.toISOString(),
            recoveredAt: null,
            escalationHistory: [],
            payload: { pointCode: 'TMP-001', value: 90 },
            disposalStatus: 'PENDING',
            disposedAt: fixedNow.toISOString(),
            disposedBy: 'safety-1',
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

describe('HazardTaskOutboxProcessor', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(fixedNow);
  });

  afterEach(() => {
    jest.useRealTimers();
    delete process.env.HAZARD_OUTBOX_DB_FILE;
    delete process.env.DISPOSALS_DB_FILE;
    delete process.env.ALARMS_DB_FILE;
  });

  it('processes a pending CREATE_HAZARD_TASK outbox record and backfills disposal task fields exactly once', async () => {
    process.env.HAZARD_OUTBOX_DB_FILE = createOutboxFile({
      outboxRecords: [
        {
          id: 'outbox-001',
          type: 'CREATE_HAZARD_TASK',
          status: 'PENDING',
          aggregateId: 'disposal-001',
          idempotencyKey: 'alarm-disposal:disposal-001',
          payload: {
            disposalRecordId: 'disposal-001',
            alarmId: 'alarm-001',
          },
          attempts: 0,
          maxAttempts: 3,
          lastError: null,
          nextAttemptAt: fixedNow.toISOString(),
          createdAt: fixedNow.toISOString(),
          updatedAt: fixedNow.toISOString(),
        },
      ],
    });
    process.env.DISPOSALS_DB_FILE = createDisposalsFile();
    process.env.ALARMS_DB_FILE = createAlarmStoreFile();

    const realtime = new RealtimeService();
    const alarmService = new AlarmService(realtime);
    const disposalService = new DisposalService(realtime, alarmService);
    const processor = new HazardTaskOutboxProcessor(
      new HazardTaskIntegrationService(),
      disposalService,
      new MockHazardInspectionTaskPort(),
    );
    const result = await processor.processNextPending();

    expect(result).toEqual(
      expect.objectContaining({
        processed: true,
        status: 'SUCCEEDED',
      }),
    );

    const outboxStore = JSON.parse(readFileSync(process.env.HAZARD_OUTBOX_DB_FILE, 'utf8')) as {
      outboxRecords: Array<{ status: string; attempts: number }>;
    };
    const disposalsStore = JSON.parse(readFileSync(process.env.DISPOSALS_DB_FILE, 'utf8')) as {
      disposalRecords: Array<{ status: string; hazardTaskCode: string | null }>;
    };

    expect(outboxStore.outboxRecords[0]).toEqual(
      expect.objectContaining({
        status: 'SUCCEEDED',
        attempts: 1,
      }),
    );
    expect(disposalsStore.disposalRecords[0]).toEqual(
      expect.objectContaining({
        status: 'COMPLETED',
        hazardTaskCode: expect.stringMatching(/^HZ-/),
      }),
    );
  });

  it('retries failed deliveries and moves the record to DEAD_LETTER after max attempts', async () => {
    process.env.HAZARD_OUTBOX_DB_FILE = createOutboxFile({
      outboxRecords: [
        {
          id: 'outbox-002',
          type: 'CREATE_HAZARD_TASK',
          status: 'PENDING',
          aggregateId: 'disposal-001',
          idempotencyKey: 'alarm-disposal:disposal-001',
          payload: {
            disposalRecordId: 'disposal-001',
            alarmId: 'alarm-001',
            simulateFailure: true,
          },
          attempts: 2,
          maxAttempts: 3,
          lastError: 'network timeout',
          nextAttemptAt: fixedNow.toISOString(),
          createdAt: fixedNow.toISOString(),
          updatedAt: fixedNow.toISOString(),
        },
      ],
    });
    process.env.DISPOSALS_DB_FILE = createDisposalsFile();
    process.env.ALARMS_DB_FILE = createAlarmStoreFile();

    const realtime = new RealtimeService();
    const alarmService = new AlarmService(realtime);
    const disposalService = new DisposalService(realtime, alarmService);
    const processor = new HazardTaskOutboxProcessor(
      new HazardTaskIntegrationService(),
      disposalService,
      new MockHazardInspectionTaskPort(),
    );
    const result = await processor.processNextPending();

    expect(result).toEqual(
      expect.objectContaining({
        processed: true,
        status: 'DEAD_LETTER',
      }),
    );

    const outboxStore = JSON.parse(readFileSync(process.env.HAZARD_OUTBOX_DB_FILE, 'utf8')) as {
      outboxRecords: Array<{ status: string; attempts: number; lastError: string | null }>;
    };

    expect(outboxStore.outboxRecords[0]).toEqual(
      expect.objectContaining({
        status: 'DEAD_LETTER',
        attempts: 3,
        lastError: expect.stringContaining('simulateFailure'),
      }),
    );
  });
});
