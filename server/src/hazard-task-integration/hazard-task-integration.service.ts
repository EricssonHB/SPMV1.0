import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

type OutboxStatus = 'PENDING' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'DEAD_LETTER';

type OutboxRecord = {
  id: string;
  type: 'CREATE_HAZARD_TASK';
  status: OutboxStatus;
  aggregateId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  nextAttemptAt: string;
  createdAt: string;
  updatedAt: string;
};

type OutboxStore = {
  outboxRecords: OutboxRecord[];
};

@Injectable()
export class HazardTaskIntegrationService {
  async listRecords(query: { status?: OutboxStatus } = {}) {
    const store = await this.readStore();
    const records = store.outboxRecords.filter((record) => {
      if (query.status && record.status !== query.status) {
        return false;
      }
      return true;
    });

    return {
      total: records.length,
      records,
    };
  }

  async createOutboxRecord(input: {
    disposalRecordId: string;
    alarmId: string;
    reason?: string | null;
  }) {
    const store = await this.readStore();
    const idempotencyKey = `alarm-disposal:${input.disposalRecordId}`;
    const existing = store.outboxRecords.find((record) => record.idempotencyKey === idempotencyKey);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const record: OutboxRecord = {
      id: randomUUID(),
      type: 'CREATE_HAZARD_TASK',
      status: 'PENDING',
      aggregateId: input.disposalRecordId,
      idempotencyKey,
      payload: {
        disposalRecordId: input.disposalRecordId,
        alarmId: input.alarmId,
        reason: input.reason ?? null,
      },
      attempts: 0,
      maxAttempts: 3,
      lastError: null,
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    };

    store.outboxRecords.unshift(record);
    await this.writeStore(store);
    return record;
  }

  async findNextPending(): Promise<OutboxRecord | null> {
    const store = await this.readStore();
    const now = new Date().toISOString();
    return store.outboxRecords.find(
      (record) =>
        (record.status === 'PENDING' || record.status === 'FAILED') &&
        record.nextAttemptAt <= now,
    ) ?? null;
  }

  async updateRecord(id: string, updater: (record: OutboxRecord) => void): Promise<OutboxRecord> {
    const store = await this.readStore();
    const record = store.outboxRecords.find((item) => item.id === id);
    if (!record) {
      throw new NotFoundException(`Outbox record not found: ${id}`);
    }
    updater(record);
    record.updatedAt = new Date().toISOString();
    await this.writeStore(store);
    return record;
  }

  async readStoreForTests() {
    return this.readStore();
  }

  private async readStore(): Promise<OutboxStore> {
    try {
      return JSON.parse(await readFile(this.storeFilePath, 'utf8')) as OutboxStore;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { outboxRecords: [] };
      }
      throw error;
    }
  }

  private async writeStore(store: OutboxStore) {
    await writeFile(this.storeFilePath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  }

  private get storeFilePath(): string {
    return process.env.HAZARD_OUTBOX_DB_FILE
      ? resolve(process.env.HAZARD_OUTBOX_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'hazard-outbox-db.json');
  }
}

export type { OutboxRecord, OutboxStatus, OutboxStore };
