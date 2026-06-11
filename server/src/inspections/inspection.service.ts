import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { AlarmService } from '../alarms/alarm.service.js';

type ThresholdComparator = '>' | '>=' | '<' | '<=' | '=' | '!=';
type InspectionTaskStatus = 'ACTIVE' | 'INACTIVE';
type InspectionTriggerType = 'MANUAL' | 'SCHEDULED';
type InspectionResult = 'NORMAL' | 'ABNORMAL';

type InspectionTaskRecord = {
  id: string;
  code: string;
  name: string;
  areaCode: string | null;
  targetType: string;
  targetId: string;
  targetCode: string;
  scheduleType: 'INTERVAL';
  intervalMinutes: number;
  latestValueThreshold: {
    comparator: ThresholdComparator;
    value: number;
  };
  status: InspectionTaskStatus;
  lastExecutedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type InspectionExecutionRecord = {
  id: string;
  taskId: string;
  taskCode: string;
  triggerType: InspectionTriggerType;
  result: InspectionResult;
  observedValue: number | string | boolean | null;
  threshold: InspectionTaskRecord['latestValueThreshold'];
  executedAt: string;
};

type InspectionStore = {
  tasks: InspectionTaskRecord[];
  executions: InspectionExecutionRecord[];
};

type TelemetryStore = {
  latestValues: Record<
    string,
    {
      pointCode: string;
      value: number | string | boolean;
      occurredAt: string;
      quality: string;
      metricKey: string;
    }
  >;
};

@Injectable()
export class InspectionService {
  constructor(private readonly alarmService: AlarmService) {}

  async listTasks(query: { areaCode?: string; status?: InspectionTaskStatus } = {}) {
    const store = await this.readStore();
    const records = store.tasks.filter((task) => {
      if (query.areaCode && task.areaCode !== query.areaCode) {
        return false;
      }
      if (query.status && task.status !== query.status) {
        return false;
      }
      return true;
    });

    return {
      total: records.length,
      records,
    };
  }

  async runDue(now: string) {
    const store = await this.readStore();
    const dueTasks = store.tasks.filter((task) => this.isDue(task, now));

    let abnormalCount = 0;

    for (const task of dueTasks) {
      const execution = await this.runTask(task.id, {
        now,
        triggerType: 'SCHEDULED',
      });
      if (execution.result === 'ABNORMAL') {
        abnormalCount += 1;
      }
    }

    return {
      triggeredCount: dueTasks.length,
      abnormalCount,
    };
  }

  async runTask(
    taskId: string,
    input: {
      now: string;
      triggerType: InspectionTriggerType;
    },
  ): Promise<InspectionExecutionRecord> {
    const store = await this.readStore();
    const task = store.tasks.find((item) => item.id === taskId && item.status === 'ACTIVE');
    if (!task) {
      throw new NotFoundException(`Inspection task not found: ${taskId}`);
    }

    const latestTelemetry = await this.readLatestTelemetry(task.targetCode);
    const abnormal = this.matchesThreshold(
      latestTelemetry?.value ?? null,
      task.latestValueThreshold.comparator,
      task.latestValueThreshold.value,
    );

    const execution: InspectionExecutionRecord = {
      id: randomUUID(),
      taskId: task.id,
      taskCode: task.code,
      triggerType: input.triggerType,
      result: abnormal ? 'ABNORMAL' : 'NORMAL',
      observedValue: latestTelemetry?.value ?? null,
      threshold: task.latestValueThreshold,
      executedAt: input.now,
    };

    task.lastExecutedAt = input.now;
    task.updatedAt = input.now;
    store.executions.unshift(execution);
    await this.writeStore(store);

    await this.syncAlarm(task, execution);

    return execution;
  }

  async listExecutions(taskId: string) {
    const store = await this.readStore();
    const task = store.tasks.find((item) => item.id === taskId);
    if (!task) {
      throw new NotFoundException(`Inspection task not found: ${taskId}`);
    }

    const records = store.executions.filter((item) => item.taskId === taskId);
    return {
      total: records.length,
      records,
    };
  }

  private async syncAlarm(
    task: InspectionTaskRecord,
    execution: InspectionExecutionRecord,
  ): Promise<void> {
    const fingerprint = `inspection:${task.id}:${task.targetId}`;
    const activeAlarm = await this.alarmService.findActiveAlarmByFingerprint(fingerprint);

    await this.alarmService.processRuleEvaluation({
      fingerprint,
      sourceType: task.targetType,
      sourceObjectId: task.targetId,
      sourceObjectCode: task.targetCode,
      ruleId: task.id,
      ruleCode: task.code,
      ruleVersionId: `${task.id}:inspection`,
      severity: 'MEDIUM',
      title: 'Inspection abnormal',
      message: `${task.name} detected abnormal condition`,
      occurredAt: execution.executedAt,
      payload: {
        taskCode: task.code,
        triggerType: execution.triggerType,
        observedValue: execution.observedValue,
        threshold: execution.threshold,
      },
      evaluation:
        execution.result === 'ABNORMAL'
          ? {
              matched: true,
              triggered: !activeAlarm,
              recovered: false,
              suppressed: false,
              windowState: {},
            }
          : {
              matched: false,
              triggered: false,
              recovered: Boolean(activeAlarm),
              suppressed: false,
              windowState: {},
            },
      escalation: null,
    });
  }

  private isDue(task: InspectionTaskRecord, now: string): boolean {
    if (task.status !== 'ACTIVE') {
      return false;
    }
    if (!task.lastExecutedAt) {
      return true;
    }
    return Date.parse(now) - Date.parse(task.lastExecutedAt) >= task.intervalMinutes * 60_000;
  }

  private async readLatestTelemetry(pointCode: string) {
    const store = JSON.parse(await readFile(this.telemetryFilePath, 'utf8')) as TelemetryStore;
    return store.latestValues[pointCode] ?? null;
  }

  private matchesThreshold(
    observedValue: number | string | boolean | null,
    comparator: ThresholdComparator,
    expectedValue: number,
  ): boolean {
    if (typeof observedValue !== 'number') {
      return false;
    }

    switch (comparator) {
      case '>':
        return observedValue > expectedValue;
      case '>=':
        return observedValue >= expectedValue;
      case '<':
        return observedValue < expectedValue;
      case '<=':
        return observedValue <= expectedValue;
      case '=':
        return observedValue === expectedValue;
      case '!=':
        return observedValue !== expectedValue;
      default:
        return false;
    }
  }

  private async readStore(): Promise<InspectionStore> {
    return JSON.parse(await readFile(this.storeFilePath, 'utf8')) as InspectionStore;
  }

  private async writeStore(store: InspectionStore): Promise<void> {
    await writeFile(this.storeFilePath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  }

  private get storeFilePath(): string {
    return process.env.INSPECTIONS_DB_FILE
      ? resolve(process.env.INSPECTIONS_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'inspections-db.json');
  }

  private get telemetryFilePath(): string {
    return process.env.TELEMETRY_DB_FILE
      ? resolve(process.env.TELEMETRY_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'telemetry-db.json');
  }
}

export type { InspectionExecutionRecord, InspectionStore, InspectionTaskRecord };
