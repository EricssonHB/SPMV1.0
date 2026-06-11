import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

type MonitoringPointStatus = 'ACTIVE' | 'INACTIVE' | 'DELETED';

type MonitoringPointRecord = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  areaCode?: string | null;
  deviceCode?: string | null;
  roomCode?: string | null;
  metricKey: string;
  unit?: string | null;
  sourceAddress: string;
  adapterConnectionId: string;
  status: MonitoringPointStatus;
  enabled: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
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

type AlarmRuleRecord = {
  id: string;
  code: string;
  name: string;
  monitoringPointId?: string | null;
  status: string;
};

type AdapterConnectionRecord = {
  id: string;
  code: string;
  name: string;
  type: string;
  enabled: boolean;
  status: string;
};

type MonitoringPointsDatabase = {
  adapterConnections: AdapterConnectionRecord[];
  monitoringPoints: MonitoringPointRecord[];
  alarmRules: AlarmRuleRecord[];
  auditLogs: AuditLogRecord[];
};

type MutationContext = {
  actorRef?: string;
  requestId?: string;
  ipAddress?: string;
};

type CreatePointInput = {
  code: string;
  name: string;
  description?: string;
  areaCode?: string;
  deviceCode?: string;
  roomCode?: string;
  metricKey: string;
  unit?: string;
  sourceAddress: string;
  adapterConnectionId: string;
  metadata?: Record<string, unknown>;
};

type UpdatePointInput = Partial<CreatePointInput>;

@Injectable()
export class MonitoringPointsService {
  async listPoints(query: Record<string, string | undefined>) {
    const database = await this.readDatabase();
    const keyword = (query.keyword ?? '').trim().toLowerCase();
    const page = Number(query.page ?? '1');
    const pageSize = Number(query.pageSize ?? '10');
    const areaCode = query.areaCode;
    const enabled = query.enabled;

    const filtered = database.monitoringPoints.filter((point) => {
      if (point.status === 'DELETED') {
        return false;
      }
      if (keyword) {
        const haystack = [
          point.code,
          point.name,
          point.metricKey,
          point.sourceAddress,
          point.areaCode ?? '',
          point.deviceCode ?? '',
          point.roomCode ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(keyword)) {
          return false;
        }
      }
      if (areaCode && point.areaCode !== areaCode) {
        return false;
      }
      if (enabled && String(point.enabled) !== enabled) {
        return false;
      }
      return true;
    });

    const start = (page - 1) * pageSize;
    return {
      page,
      pageSize,
      total: filtered.length,
      records: filtered.slice(start, start + pageSize),
    };
  }

  async createPoint(input: CreatePointInput, context: MutationContext) {
    const database = await this.readDatabase();
    this.assertUniqueCode(database.monitoringPoints, input.code);
    this.assertUniqueSourceAddress(
      database.monitoringPoints,
      input.adapterConnectionId,
      input.sourceAddress,
    );
    this.assertAdapterConnection(database.adapterConnections, input.adapterConnectionId);

    const now = new Date().toISOString();
    const record: MonitoringPointRecord = {
      id: randomUUID(),
      code: input.code.trim(),
      name: input.name.trim(),
      description: input.description?.trim() ?? null,
      areaCode: input.areaCode?.trim() ?? null,
      deviceCode: input.deviceCode?.trim() ?? null,
      roomCode: input.roomCode?.trim() ?? null,
      metricKey: input.metricKey.trim(),
      unit: input.unit?.trim() ?? null,
      sourceAddress: input.sourceAddress.trim(),
      adapterConnectionId: input.adapterConnectionId,
      status: 'ACTIVE',
      enabled: true,
      metadata: input.metadata ?? {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    database.monitoringPoints.unshift(record);
    this.appendAuditLog(database, 'monitoring-point.created', null, record, record.id, context);
    await this.writeDatabase(database);
    return record;
  }

  async updatePoint(id: string, input: UpdatePointInput, context: MutationContext) {
    const database = await this.readDatabase();
    const point = this.findActivePoint(database.monitoringPoints, id);
    const before = structuredClone(point);

    const nextCode = input.code?.trim() ?? point.code;
    const nextAdapterConnectionId = input.adapterConnectionId ?? point.adapterConnectionId;
    const nextSourceAddress = input.sourceAddress?.trim() ?? point.sourceAddress;

    this.assertUniqueCode(database.monitoringPoints, nextCode, point.id);
    this.assertUniqueSourceAddress(
      database.monitoringPoints,
      nextAdapterConnectionId,
      nextSourceAddress,
      point.id,
    );
    this.assertAdapterConnection(database.adapterConnections, nextAdapterConnectionId);

    point.code = nextCode;
    point.name = input.name?.trim() ?? point.name;
    point.description = input.description?.trim() ?? point.description ?? null;
    point.areaCode = input.areaCode?.trim() ?? point.areaCode ?? null;
    point.deviceCode = input.deviceCode?.trim() ?? point.deviceCode ?? null;
    point.roomCode = input.roomCode?.trim() ?? point.roomCode ?? null;
    point.metricKey = input.metricKey?.trim() ?? point.metricKey;
    point.unit = input.unit?.trim() ?? point.unit ?? null;
    point.sourceAddress = nextSourceAddress;
    point.adapterConnectionId = nextAdapterConnectionId;
    point.metadata = input.metadata ?? point.metadata;
    point.updatedAt = new Date().toISOString();

    this.appendAuditLog(database, 'monitoring-point.updated', before, point, point.id, context);
    await this.writeDatabase(database);
    return point;
  }

  async updatePointStatus(
    id: string,
    input: { enabled: boolean },
    context: MutationContext,
  ) {
    const database = await this.readDatabase();
    const point = this.findActivePoint(database.monitoringPoints, id);
    const before = structuredClone(point);

    point.enabled = input.enabled;
    point.status = input.enabled ? 'ACTIVE' : 'INACTIVE';
    point.updatedAt = new Date().toISOString();

    this.appendAuditLog(
      database,
      'monitoring-point.status-updated',
      before,
      point,
      point.id,
      context,
    );
    await this.writeDatabase(database);
    return point;
  }

  async deletePoint(id: string, context: MutationContext) {
    const database = await this.readDatabase();
    const point = this.findActivePoint(database.monitoringPoints, id);
    const before = structuredClone(point);
    const rulesDatabase = await this.readRulesDatabase();

    const referencedByActiveRule = database.alarmRules.some(
      (rule) => rule.monitoringPointId === id && rule.status === 'ACTIVE',
    ) || (rulesDatabase.rules ?? []).some(
      (rule) =>
        rule.status === 'PUBLISHED' &&
        Array.isArray(rule.monitoringPointIds) &&
        rule.monitoringPointIds.includes(id),
    );
    if (referencedByActiveRule) {
      throw new ConflictException('Monitoring point is still referenced by active rules');
    }

    point.enabled = false;
    point.status = 'DELETED';
    point.deletedAt = new Date().toISOString();
    point.updatedAt = point.deletedAt;

    this.appendAuditLog(database, 'monitoring-point.deleted', before, point, point.id, context);
    await this.writeDatabase(database);
    return point;
  }

  async previewPoint(id: string) {
    const database = await this.readDatabase();
    const point = this.findActivePoint(database.monitoringPoints, id);

    return {
      pointId: point.id,
      pointCode: point.code,
      adapterConnectionId: point.adapterConnectionId,
      sample: {
        messageId: `preview-${point.id}-${Date.now()}`,
        metricKey: point.metricKey,
        sourceAddress: point.sourceAddress,
        value: 42.5,
        quality: 'GOOD',
        sampledAt: new Date().toISOString(),
      },
      status: 'placeholder',
    };
  }

  async exportPoints() {
    return {
      status: 'placeholder',
      fileName: 'monitoring-points-template.csv',
      downloadUrl: null,
    };
  }

  async importPoints(input: { fileName?: string }) {
    return {
      status: 'placeholder',
      acceptedFileName: input.fileName ?? 'unknown',
      importedCount: 0,
    };
  }

  async listAuditLogs() {
    const database = await this.readDatabase();
    return database.auditLogs;
  }

  private async readDatabase(): Promise<MonitoringPointsDatabase> {
    return JSON.parse(
      await readFile(this.databaseFilePath, 'utf8'),
    ) as MonitoringPointsDatabase;
  }

  private async readRulesDatabase(): Promise<{
    rules?: Array<{
      status: string;
      monitoringPointIds?: string[];
    }>;
  }> {
    if (!process.env.RULES_DB_FILE) {
      return {};
    }

    return JSON.parse(await readFile(resolve(process.env.RULES_DB_FILE), 'utf8')) as {
      rules?: Array<{
        status: string;
        monitoringPointIds?: string[];
      }>;
    };
  }

  private async writeDatabase(database: MonitoringPointsDatabase) {
    await writeFile(this.databaseFilePath, `${JSON.stringify(database, null, 2)}\n`, 'utf8');
  }

  private get databaseFilePath(): string {
    return process.env.MONITORING_POINTS_DB_FILE
      ? resolve(process.env.MONITORING_POINTS_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'monitoringPoints.json');
  }

  private findActivePoint(points: MonitoringPointRecord[], id: string) {
    const point = points.find((item) => item.id === id && item.status !== 'DELETED');
    if (!point) {
      throw new NotFoundException(`Monitoring point not found: ${id}`);
    }
    return point;
  }

  private assertUniqueCode(points: MonitoringPointRecord[], code: string, currentId?: string) {
    if (
      points.some(
        (point) =>
          point.code === code.trim() &&
          point.status !== 'DELETED' &&
          point.id !== currentId,
      )
    ) {
      throw new ConflictException('Monitoring point code already exists');
    }
  }

  private assertUniqueSourceAddress(
    points: MonitoringPointRecord[],
    adapterConnectionId: string,
    sourceAddress: string,
    currentId?: string,
  ) {
    if (
      points.some(
        (point) =>
          point.adapterConnectionId === adapterConnectionId &&
          point.sourceAddress === sourceAddress.trim() &&
          point.status !== 'DELETED' &&
          point.id !== currentId,
      )
    ) {
      throw new ConflictException(
        'Monitoring point sourceAddress already exists for this adapter connection',
      );
    }
  }

  private assertAdapterConnection(
    adapterConnections: AdapterConnectionRecord[],
    adapterConnectionId: string,
  ) {
    const adapter = adapterConnections.find((item) => item.id === adapterConnectionId);
    if (!adapter) {
      throw new ConflictException('Adapter connection does not exist');
    }
  }

  private appendAuditLog(
    database: MonitoringPointsDatabase,
    action: string,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
    resourceId: string,
    context: MutationContext,
  ) {
    database.auditLogs.unshift({
      id: randomUUID(),
      actorRef: context.actorRef ?? null,
      action,
      resourceType: 'MonitoringPoint',
      resourceId,
      requestId: context.requestId ?? null,
      ipAddress: context.ipAddress ?? null,
      before,
      after,
      metadata: {},
      occurredAt: new Date().toISOString(),
    });
  }
}
