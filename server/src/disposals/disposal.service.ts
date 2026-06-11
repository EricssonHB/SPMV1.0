import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { AlarmService, type AlarmStore } from '../alarms/alarm.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

type DisposalAction =
  | 'CREATE_HAZARD_TASK'
  | 'START_EMERGENCY_RESPONSE'
  | 'ACKNOWLEDGE_ONLY';

type DisposalStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED';

type DisposalRecord = {
  id: string;
  alarmId: string;
  action: DisposalAction;
  status: DisposalStatus;
  reason: string | null;
  actorRef: string | null;
  requestId: string | null;
  ipAddress: string | null;
  hazardTaskId: string | null;
  hazardTaskCode: string | null;
  hazardTaskUrl: string | null;
  createdAt: string;
};

type AuditLogRecord = {
  id: string;
  actorRef: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  occurredAt: string;
};

type DisposalsStore = {
  disposalRecords: DisposalRecord[];
  auditLogs: AuditLogRecord[];
};

type MutationContext = {
  actorRef?: string;
  requestId?: string;
  ipAddress?: string;
};

@Injectable()
export class DisposalService {
  constructor(
    private readonly realtimeService: RealtimeService,
    private readonly alarmService?: AlarmService,
  ) {}

  async disposeAlarm(
    alarmId: string,
    input: { action: DisposalAction; reason?: string },
    context: MutationContext,
  ): Promise<DisposalRecord> {
    const store = await this.readStore();
    const alarm = await this.alarmService?.findAlarmById(alarmId);

    if (!alarm) {
      throw new NotFoundException(`Alarm not found: ${alarmId}`);
    }
    if (alarm.status === 'DISPOSED') {
      throw new ConflictException('Alarm is already disposed');
    }
    if (store.disposalRecords.some((record) => record.alarmId === alarmId)) {
      throw new ConflictException('Alarm is already disposed');
    }
    if (input.action === 'ACKNOWLEDGE_ONLY' && !input.reason?.trim()) {
      throw new ConflictException('ACKNOWLEDGE_ONLY reason is required');
    }

    const now = new Date().toISOString();
    const status: DisposalStatus = input.action === 'CREATE_HAZARD_TASK' ? 'PENDING' : 'COMPLETED';
    const record: DisposalRecord = {
      id: randomUUID(),
      alarmId,
      action: input.action,
      status,
      reason: input.reason?.trim() ?? null,
      actorRef: context.actorRef ?? null,
      requestId: context.requestId ?? null,
      ipAddress: context.ipAddress ?? null,
      hazardTaskId: null,
      hazardTaskCode: null,
      hazardTaskUrl: null,
      createdAt: now,
    };

    store.disposalRecords.unshift(record);
    this.appendAuditLog(store, 'alarm.disposal.created', null, record, record.id, context);
    await this.alarmService?.markAlarmDisposed(alarmId, {
      disposalStatus: status,
      disposedAt: now,
      disposedBy: context.actorRef ?? null,
    });
    await this.writeStore(store);

    this.realtimeService.publish('alarm:all', 'alarm.disposed', {
      alarmId,
      disposalRecordId: record.id,
      action: record.action,
      status: record.status,
      actorRef: record.actorRef,
      occurredAt: now,
    });

    return record;
  }

  async listPendingDisposals() {
    return this.listByStatus('PENDING');
  }

  async listCompletedDisposals() {
    return this.listByStatus('COMPLETED');
  }

  async updateDisposalResult(
    id: string,
    input: {
      status: 'COMPLETED' | 'PROCESSING';
      hazardTaskId?: string | null;
      hazardTaskCode?: string | null;
      hazardTaskUrl?: string | null;
    },
  ): Promise<DisposalRecord> {
    const store = await this.readStore();
    const record = store.disposalRecords.find((item) => item.id === id);
    if (!record) {
      throw new NotFoundException(`Disposal record not found: ${id}`);
    }

    record.status = input.status;
    record.hazardTaskId = input.hazardTaskId ?? record.hazardTaskId;
    record.hazardTaskCode = input.hazardTaskCode ?? record.hazardTaskCode;
    record.hazardTaskUrl = input.hazardTaskUrl ?? record.hazardTaskUrl;

    await this.writeStore(store);
    await this.alarmService?.markAlarmDisposed(record.alarmId, {
      disposalStatus: input.status,
      disposedAt: new Date().toISOString(),
      disposedBy: record.actorRef,
    });

    return record;
  }

  async findDisposalById(id: string): Promise<DisposalRecord | null> {
    const store = await this.readStore();
    return store.disposalRecords.find((record) => record.id === id) ?? null;
  }

  async readAlarmStoreForTests(): Promise<AlarmStore> {
    if (!this.alarmService) {
      throw new Error('AlarmService is not available');
    }
    return this.alarmService.readStoreForTests();
  }

  private async listByStatus(status: DisposalStatus) {
    const store = await this.readStore();
    const records = store.disposalRecords.filter((record) => record.status === status);
    return {
      total: records.length,
      records,
    };
  }

  private appendAuditLog(
    store: DisposalsStore,
    action: string,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
    resourceId: string,
    context: MutationContext,
  ) {
    store.auditLogs.unshift({
      id: randomUUID(),
      actorRef: context.actorRef ?? null,
      action,
      resourceType: 'AlarmDisposalRecord',
      resourceId,
      requestId: context.requestId ?? null,
      ipAddress: context.ipAddress ?? null,
      before,
      after,
      metadata: {},
      occurredAt: new Date().toISOString(),
    });
  }

  private async readStore(): Promise<DisposalsStore> {
    return JSON.parse(await readFile(this.storeFilePath, 'utf8')) as DisposalsStore;
  }

  private async writeStore(store: DisposalsStore) {
    await writeFile(this.storeFilePath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  }

  private get storeFilePath(): string {
    return process.env.DISPOSALS_DB_FILE
      ? resolve(process.env.DISPOSALS_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'disposals-db.json');
  }
}

export type { DisposalAction, DisposalRecord, DisposalsStore };
