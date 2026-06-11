import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { RealtimeService } from '../realtime/realtime.service.js';
import type { RuleEvaluationResult, RuleWindowState } from '../rule-engine/domain/rule-evaluator.js';

type AlarmStatus = 'ACTIVE' | 'RECOVERED' | 'DISPOSED';
type OccurrenceStatus = 'ACTIVE' | 'RECOVERED' | 'SUPPRESSED';

type AlarmRecord = {
  id: string;
  fingerprint: string;
  sourceType: string;
  sourceObjectId: string;
  sourceObjectCode: string;
  ruleId: string;
  ruleCode: string;
  ruleVersionId: string;
  severity: string;
  title: string;
  message: string;
  status: AlarmStatus;
  repeatCount: number;
  firstOccurredAt: string;
  lastOccurredAt: string;
  recoveredAt: string | null;
  escalationHistory: Array<{
    occurredAt: string;
    targetSeverity: string;
  }>;
  payload: Record<string, unknown>;
  disposalStatus?: 'PENDING' | 'PROCESSING' | 'COMPLETED';
  disposedAt?: string | null;
  disposedBy?: string | null;
  deviceName?: string | null;
  deviceType?: string | null;
  modelName?: string | null;
  buildingName?: string | null;
  manager?: string | null;
  deviceArchiveStatus?: string | null;
  deviceArchiveMissing?: boolean;
};

type AlarmOccurrenceRecord = {
  id: string;
  alarmId: string | null;
  fingerprint: string;
  status: OccurrenceStatus;
  occurredAt: string;
  suppressionReason: string | null;
  payload: Record<string, unknown>;
};

type AlarmStore = {
  alarms: AlarmRecord[];
  occurrences: AlarmOccurrenceRecord[];
  ruleWindows: Record<string, RuleWindowState>;
};

type EquipmentArchiveRecord = {
  code: string;
  name: string | null;
  deviceType: string | null;
  modelName: string | null;
  buildingName: string | null;
  manager: string | null;
  status: string | null;
};

type ProcessRuleEvaluationInput = {
  fingerprint: string;
  sourceType: string;
  sourceObjectId: string;
  sourceObjectCode: string;
  ruleId: string;
  ruleCode: string;
  ruleVersionId: string;
  severity: string;
  title: string;
  message: string;
  occurredAt: string;
  payload: Record<string, unknown>;
  evaluation: RuleEvaluationResult;
  escalation?: {
    repeatCountThreshold: number;
    targetSeverity: string;
  } | null;
};

@Injectable()
export class AlarmService {
  constructor(private readonly realtimeService: RealtimeService) {}

  async processRuleEvaluation(input: ProcessRuleEvaluationInput) {
    const store = await this.readStore();
    store.ruleWindows[input.ruleId] = input.evaluation.windowState;

    if (input.evaluation.suppressed) {
      store.occurrences.unshift({
        id: randomUUID(),
        alarmId: null,
        fingerprint: input.fingerprint,
        status: 'SUPPRESSED',
        occurredAt: input.occurredAt,
        suppressionReason: input.evaluation.suppressionReason ?? null,
        payload: input.payload,
      });
      await this.writeStore(store);
      return { action: 'suppressed' as const };
    }

    const activeAlarm = store.alarms.find(
      (alarm) => alarm.fingerprint === input.fingerprint && alarm.status === 'ACTIVE',
    );

    if (input.evaluation.recovered) {
      if (!activeAlarm) {
        await this.writeStore(store);
        return { action: 'ignored' as const };
      }

      activeAlarm.status = 'RECOVERED';
      activeAlarm.lastOccurredAt = input.occurredAt;
      activeAlarm.recoveredAt = input.occurredAt;

      store.occurrences.unshift({
        id: randomUUID(),
        alarmId: activeAlarm.id,
        fingerprint: input.fingerprint,
        status: 'RECOVERED',
        occurredAt: input.occurredAt,
        suppressionReason: null,
        payload: input.payload,
      });
      await this.writeStore(store);
      this.publish('alarm.recovered', activeAlarm);
      return { action: 'recovered' as const, alarm: activeAlarm };
    }

    if (!input.evaluation.matched) {
      await this.writeStore(store);
      return { action: 'ignored' as const };
    }

    if (!activeAlarm) {
      const alarm: AlarmRecord = {
        id: randomUUID(),
        fingerprint: input.fingerprint,
        sourceType: input.sourceType,
        sourceObjectId: input.sourceObjectId,
        sourceObjectCode: input.sourceObjectCode,
        ruleId: input.ruleId,
        ruleCode: input.ruleCode,
        ruleVersionId: input.ruleVersionId,
        severity: input.severity,
        title: input.title,
        message: input.message,
        status: 'ACTIVE',
        repeatCount: 1,
        firstOccurredAt: input.occurredAt,
        lastOccurredAt: input.occurredAt,
        recoveredAt: null,
        escalationHistory: [],
        payload: input.payload,
      };

      store.alarms.unshift(alarm);
      store.occurrences.unshift({
        id: randomUUID(),
        alarmId: alarm.id,
        fingerprint: input.fingerprint,
        status: 'ACTIVE',
        occurredAt: input.occurredAt,
        suppressionReason: null,
        payload: input.payload,
      });
      await this.writeStore(store);
      this.publish('alarm.created', alarm);
      return { action: 'created' as const, alarm };
    }

    activeAlarm.repeatCount += 1;
    activeAlarm.lastOccurredAt = input.occurredAt;
    activeAlarm.payload = input.payload;

    if (
      input.escalation &&
      activeAlarm.repeatCount >= input.escalation.repeatCountThreshold &&
      activeAlarm.severity !== input.escalation.targetSeverity
    ) {
      activeAlarm.severity = input.escalation.targetSeverity;
      activeAlarm.escalationHistory.push({
        occurredAt: input.occurredAt,
        targetSeverity: input.escalation.targetSeverity,
      });
    }

    store.occurrences.unshift({
      id: randomUUID(),
      alarmId: activeAlarm.id,
      fingerprint: input.fingerprint,
      status: 'ACTIVE',
      occurredAt: input.occurredAt,
      suppressionReason: null,
      payload: input.payload,
    });
    await this.writeStore(store);
    this.publish('alarm.updated', activeAlarm);
    return { action: 'updated' as const, alarm: activeAlarm };
  }

  async listAlarms(query: Record<string, string | undefined>) {
    const [store, equipmentArchive] = await Promise.all([
      this.readStore(),
      this.readEquipmentArchive(),
    ]);
    const equipmentByCode = new Map(equipmentArchive.map((item) => [item.code, item]));
    const sourceType = query.sourceType;
    const status = query.status;
    const page = Number(query.page ?? '1');
    const pageSize = Number(query.pageSize ?? '10');

    const filtered = store.alarms.filter((alarm) => {
      if (sourceType && alarm.sourceType !== sourceType) {
        return false;
      }
      if (status && alarm.status !== status) {
        return false;
      }
      return true;
    });

    const start = (page - 1) * pageSize;
    const records = filtered.slice(start, start + pageSize).map((alarm) => {
      if (alarm.sourceType !== 'DEVICE') {
        return alarm;
      }
      const equipment = equipmentByCode.get(alarm.sourceObjectCode);
      return {
        ...alarm,
        deviceName: equipment?.name ?? null,
        deviceType: equipment?.deviceType ?? null,
        modelName: equipment?.modelName ?? null,
        buildingName: equipment?.buildingName ?? null,
        manager: equipment?.manager ?? null,
        deviceArchiveStatus: equipment?.status ?? null,
        deviceArchiveMissing: Boolean(alarm.sourceObjectCode && !equipment),
      };
    });
    return {
      page,
      pageSize,
      total: filtered.length,
      records,
    };
  }

  async readStoreForTests() {
    return this.readStore();
  }

  async findAlarmById(id: string): Promise<AlarmRecord | null> {
    const store = await this.readStore();
    return store.alarms.find((alarm) => alarm.id === id) ?? null;
  }

  async markAlarmDisposed(
    id: string,
    input: {
      disposalStatus: 'PENDING' | 'PROCESSING' | 'COMPLETED';
      disposedAt: string;
      disposedBy: string | null;
    },
  ): Promise<AlarmRecord> {
    const store = await this.readStore();
    const alarm = store.alarms.find((item) => item.id === id);
    if (!alarm) {
      throw new Error(`Alarm not found: ${id}`);
    }

    alarm.status = 'DISPOSED';
    alarm.disposalStatus = input.disposalStatus;
    alarm.disposedAt = input.disposedAt;
    alarm.disposedBy = input.disposedBy;
    alarm.lastOccurredAt = input.disposedAt;

    await this.writeStore(store);
    return alarm;
  }

  async getRuleWindowState(ruleId: string): Promise<RuleWindowState> {
    const store = await this.readStore();
    return store.ruleWindows[ruleId] ?? {};
  }

  async findActiveAlarmByFingerprint(fingerprint: string): Promise<AlarmRecord | null> {
    const store = await this.readStore();
    return store.alarms.find(
      (alarm) => alarm.fingerprint === fingerprint && alarm.status === 'ACTIVE',
    ) ?? null;
  }

  private publish(event: string, alarm: AlarmRecord) {
    const payload = {
      id: alarm.id,
      fingerprint: alarm.fingerprint,
      sourceType: alarm.sourceType,
      sourceObjectCode: alarm.sourceObjectCode,
      ruleCode: alarm.ruleCode,
      severity: alarm.severity,
      title: alarm.title,
      message: alarm.message,
      status: alarm.status,
      repeatCount: alarm.repeatCount,
      occurredAt: alarm.lastOccurredAt,
    };

    this.realtimeService.publish('alarm:all', event, payload);
    this.realtimeService.publish(`alarm:${alarm.sourceType}`, event, payload);
  }

  private async readStore(): Promise<AlarmStore> {
    return JSON.parse(await readFile(this.storeFilePath, 'utf8')) as AlarmStore;
  }

  private async readEquipmentArchive(): Promise<EquipmentArchiveRecord[]> {
    const file = process.env.MASTER_DATA_DB_FILE
      ? resolve(process.env.MASTER_DATA_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'masterData.json');
    const database = JSON.parse(await readFile(file, 'utf8')) as {
      equipment?: Array<Record<string, unknown>>;
    };
    return (database.equipment ?? []).map((item) => ({
      code: String(item.code ?? ''),
      name: item.name ? String(item.name) : null,
      deviceType: item.deviceType ? String(item.deviceType) : null,
      modelName: item.modelName ? String(item.modelName) : null,
      buildingName: item.buildingName ? String(item.buildingName) : null,
      manager: item.manager ? String(item.manager) : null,
      status: item.status ? String(item.status) : null,
    }));
  }

  private async writeStore(store: AlarmStore) {
    await writeFile(this.storeFilePath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  }

  private get storeFilePath(): string {
    return process.env.ALARMS_DB_FILE
      ? resolve(process.env.ALARMS_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'alarms-db.json');
  }
}

export type { AlarmRecord, AlarmStore, ProcessRuleEvaluationInput };
