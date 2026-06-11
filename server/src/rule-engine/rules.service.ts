import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { RuleCondition, RuleDefinition } from './domain/rule-ast.js';
import {
  RuleEvaluator,
  type RuleEvaluationContext,
} from './domain/rule-evaluator.js';
import { RuleValidator } from './domain/rule-validator.js';

type RuleLifecycleStatus = 'DRAFT' | 'PUBLISHED' | 'DISABLED';
type RuleVersionStatus = 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED';

type MutationContext = {
  actorRef?: string;
  requestId?: string;
  ipAddress?: string;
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

type RuleSummaryRecord = {
  id: string;
  code: string;
  name: string;
  sourceType: RuleDefinition['sourceType'];
  severity: RuleDefinition['severity'];
  status: RuleLifecycleStatus;
  monitoringPointIds: string[];
  alarmTitle: string;
  alarmMessage: string;
  draftVersionNumber: number | null;
  publishedVersionNumber: number | null;
  currentDraftVersionId: string | null;
  publishedVersionId: string | null;
  createdAt: string;
  updatedAt: string;
  disabledAt: string | null;
};

type RuleVersionRecord = {
  id: string;
  ruleId: string;
  versionNumber: number;
  status: RuleVersionStatus;
  definition: RuleDefinition;
  monitoringPointIds: string[];
  alarmTitle: string;
  alarmMessage: string;
  maintenanceWindows: Array<{
    id: string;
    startAt: string;
    endAt: string;
    reason?: string;
  }>;
  escalation: {
    repeatCountThreshold: number;
    targetSeverity: RuleDefinition['severity'];
  } | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
};

type RulesDatabase = {
  rules: RuleSummaryRecord[];
  ruleVersions: RuleVersionRecord[];
  auditLogs: AuditLogRecord[];
};

type MonitoringPointRecord = {
  id: string;
  code: string;
  status: string;
  enabled: boolean;
};

type CreateRuleInput = {
  code: string;
  name: string;
  sourceType: RuleDefinition['sourceType'];
  severity: RuleDefinition['severity'];
  monitoringPointIds: string[];
  alarmTitle: string;
  alarmMessage: string;
  condition: RuleCondition;
  recoveryCondition?: RuleCondition;
  maintenanceWindows?: RuleVersionRecord['maintenanceWindows'];
  escalation?: RuleVersionRecord['escalation'];
};

type UpdateRuleInput = Partial<CreateRuleInput>;

type PublishedRuleRecord = RuleSummaryRecord & {
  version: RuleVersionRecord;
};

@Injectable()
export class RulesService {
  private readonly validator = new RuleValidator();
  private readonly evaluator = new RuleEvaluator();

  async listRules(query: Record<string, string | undefined>) {
    const database = await this.readDatabase();
    const keyword = (query.keyword ?? '').trim().toLowerCase();
    const status = query.status;
    const page = Number(query.page ?? '1');
    const pageSize = Number(query.pageSize ?? '10');

    const filtered = database.rules.filter((rule) => {
      if (keyword) {
        const haystack = [rule.code, rule.name, rule.alarmTitle, rule.alarmMessage]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(keyword)) {
          return false;
        }
      }

      if (status && rule.status !== status) {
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

  async createRule(input: CreateRuleInput, context: MutationContext) {
    const database = await this.readDatabase();
    this.assertUniqueCode(database.rules, input.code);
    const points = await this.readMonitoringPoints();
    this.assertMonitoringPointsExist(points, input.monitoringPointIds);

    const now = new Date().toISOString();
    const ruleId = randomUUID();
    const versionId = randomUUID();
    const definition = this.buildDefinition(input);
    const version = this.buildVersionRecord(
      versionId,
      ruleId,
      1,
      'DRAFT',
      definition,
      input,
      now,
    );
    const rule: RuleSummaryRecord = {
      id: ruleId,
      code: input.code.trim(),
      name: input.name.trim(),
      sourceType: input.sourceType,
      severity: input.severity,
      status: 'DRAFT',
      monitoringPointIds: [...input.monitoringPointIds],
      alarmTitle: input.alarmTitle.trim(),
      alarmMessage: input.alarmMessage.trim(),
      draftVersionNumber: 1,
      publishedVersionNumber: null,
      currentDraftVersionId: versionId,
      publishedVersionId: null,
      createdAt: now,
      updatedAt: now,
      disabledAt: null,
    };

    database.rules.unshift(rule);
    database.ruleVersions.unshift(version);
    this.appendAuditLog(database, 'rule.created', null, rule, rule.id, context);
    await this.writeDatabase(database);
    return rule;
  }

  async updateRule(id: string, input: UpdateRuleInput, context: MutationContext) {
    const database = await this.readDatabase();
    const rule = this.findRule(database, id);

    if (!rule.currentDraftVersionId) {
      throw new ConflictException('Published rules cannot be modified directly');
    }

    const version = this.findVersion(database, rule.currentDraftVersionId);
    const beforeRule = structuredClone(rule);
    const beforeVersion = structuredClone(version);
    const nextCode = input.code?.trim() ?? rule.code;

    this.assertUniqueCode(database.rules, nextCode, rule.id);
    const nextMonitoringPointIds = input.monitoringPointIds ?? version.monitoringPointIds;
    const points = await this.readMonitoringPoints();
    this.assertMonitoringPointsExist(points, nextMonitoringPointIds);

    const nextDefinition = this.buildDefinition({
      code: nextCode,
      name: input.name?.trim() ?? rule.name,
      sourceType: input.sourceType ?? rule.sourceType,
      severity: input.severity ?? rule.severity,
      monitoringPointIds: nextMonitoringPointIds,
      alarmTitle: input.alarmTitle?.trim() ?? version.alarmTitle,
      alarmMessage: input.alarmMessage?.trim() ?? version.alarmMessage,
      condition: input.condition ?? version.definition.condition,
      recoveryCondition: input.recoveryCondition ?? version.definition.recoveryCondition,
      maintenanceWindows: input.maintenanceWindows ?? version.maintenanceWindows,
      escalation: input.escalation ?? version.escalation,
    });

    rule.code = nextCode;
    rule.name = input.name?.trim() ?? rule.name;
    rule.sourceType = input.sourceType ?? rule.sourceType;
    rule.severity = input.severity ?? rule.severity;
    rule.monitoringPointIds = [...nextMonitoringPointIds];
    rule.alarmTitle = input.alarmTitle?.trim() ?? rule.alarmTitle;
    rule.alarmMessage = input.alarmMessage?.trim() ?? rule.alarmMessage;
    rule.updatedAt = new Date().toISOString();

    version.definition = nextDefinition;
    version.monitoringPointIds = [...nextMonitoringPointIds];
    version.alarmTitle = input.alarmTitle?.trim() ?? version.alarmTitle;
    version.alarmMessage = input.alarmMessage?.trim() ?? version.alarmMessage;
    version.maintenanceWindows = input.maintenanceWindows ?? version.maintenanceWindows;
    version.escalation = input.escalation ?? version.escalation;
    version.updatedAt = rule.updatedAt;

    this.appendAuditLog(
      database,
      'rule.updated',
      { rule: beforeRule, version: beforeVersion },
      { rule, version },
      rule.id,
      context,
    );
    await this.writeDatabase(database);
    return rule;
  }

  async publishRule(id: string, context: MutationContext) {
    const database = await this.readDatabase();
    const rule = this.findRule(database, id);

    if (!rule.currentDraftVersionId) {
      throw new ConflictException('No draft version available to publish');
    }

    const draftVersion = this.findVersion(database, rule.currentDraftVersionId);
    this.assertPublishable(draftVersion);

    const before = structuredClone(rule);
    const now = new Date().toISOString();

    if (rule.publishedVersionId) {
      const currentPublished = this.findVersion(database, rule.publishedVersionId);
      currentPublished.status = 'SUPERSEDED';
      currentPublished.updatedAt = now;
    }

    draftVersion.status = 'PUBLISHED';
    draftVersion.publishedAt = now;
    draftVersion.updatedAt = now;

    rule.status = 'PUBLISHED';
    rule.publishedVersionId = draftVersion.id;
    rule.publishedVersionNumber = draftVersion.versionNumber;
    rule.currentDraftVersionId = null;
    rule.draftVersionNumber = null;
    rule.disabledAt = null;
    rule.updatedAt = now;

    this.appendAuditLog(database, 'rule.published', before, rule, rule.id, context);
    await this.writeDatabase(database);
    return rule;
  }

  async createNewVersion(id: string, context: MutationContext) {
    const database = await this.readDatabase();
    const rule = this.findRule(database, id);

    if (rule.currentDraftVersionId) {
      throw new ConflictException('A draft version already exists');
    }
    if (!rule.publishedVersionId) {
      throw new ConflictException('Cannot create a new version before the first publish');
    }

    const publishedVersion = this.findVersion(database, rule.publishedVersionId);
    const nextVersionNumber =
      Math.max(
        ...database.ruleVersions
          .filter((version) => version.ruleId === rule.id)
          .map((version) => version.versionNumber),
      ) + 1;

    const now = new Date().toISOString();
    const nextVersion: RuleVersionRecord = {
      ...structuredClone(publishedVersion),
      id: randomUUID(),
      versionNumber: nextVersionNumber,
      status: 'DRAFT',
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
    };

    const before = structuredClone(rule);
    rule.status = 'DRAFT';
    rule.currentDraftVersionId = nextVersion.id;
    rule.draftVersionNumber = nextVersion.versionNumber;
    rule.updatedAt = now;

    database.ruleVersions.unshift(nextVersion);
    this.appendAuditLog(database, 'rule.new-version-created', before, rule, rule.id, context);
    await this.writeDatabase(database);
    return rule;
  }

  async updateRuleStatus(
    id: string,
    input: { status: RuleLifecycleStatus },
    context: MutationContext,
  ) {
    const database = await this.readDatabase();
    const rule = this.findRule(database, id);
    const before = structuredClone(rule);

    if (input.status !== 'DISABLED') {
      throw new ConflictException('Only DISABLED status transitions are supported');
    }
    if (!rule.publishedVersionId) {
      throw new ConflictException('Only published rules can be disabled');
    }

    rule.status = 'DISABLED';
    rule.disabledAt = new Date().toISOString();
    rule.updatedAt = rule.disabledAt;

    this.appendAuditLog(database, 'rule.status-updated', before, rule, rule.id, context);
    await this.writeDatabase(database);
    return rule;
  }

  async testRunRule(id: string, context: RuleEvaluationContext) {
    const database = await this.readDatabase();
    const rule = this.findRule(database, id);
    const versionId = rule.currentDraftVersionId ?? rule.publishedVersionId;

    if (!versionId) {
      throw new NotFoundException(`Rule version not found for rule: ${id}`);
    }

    const version = this.findVersion(database, versionId);
    return this.evaluator.evaluate(version.definition, context);
  }

  async listPublishedRules(): Promise<PublishedRuleRecord[]> {
    const database = await this.readDatabase();

    return database.rules
      .filter((rule) => rule.status === 'PUBLISHED' && rule.publishedVersionId)
      .map((rule) => ({
        ...rule,
        version: this.findVersion(database, rule.publishedVersionId!),
      }));
  }

  async listAuditLogs() {
    const database = await this.readDatabase();
    return database.auditLogs;
  }

  private assertPublishable(version: RuleVersionRecord) {
    const result = this.validator.validate(version.definition);
    if (!result.valid) {
      throw new ConflictException(result.errors.join('; '));
    }

    if (!version.alarmTitle.trim() || !version.alarmMessage.trim()) {
      throw new ConflictException('Published rules require alarmTitle and alarmMessage');
    }
  }

  private buildDefinition(input: CreateRuleInput): RuleDefinition {
    return {
      code: input.code.trim(),
      name: input.name.trim(),
      sourceType: input.sourceType,
      severity: input.severity,
      condition: input.condition,
      recoveryCondition: input.recoveryCondition,
    };
  }

  private buildVersionRecord(
    id: string,
    ruleId: string,
    versionNumber: number,
    status: RuleVersionStatus,
    definition: RuleDefinition,
    input: CreateRuleInput,
    now: string,
  ): RuleVersionRecord {
    return {
      id,
      ruleId,
      versionNumber,
      status,
      definition,
      monitoringPointIds: [...input.monitoringPointIds],
      alarmTitle: input.alarmTitle.trim(),
      alarmMessage: input.alarmMessage.trim(),
      maintenanceWindows: input.maintenanceWindows ?? [],
      escalation: input.escalation ?? null,
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
    };
  }

  private async readMonitoringPoints(): Promise<MonitoringPointRecord[]> {
    const file = process.env.MONITORING_POINTS_DB_FILE
      ? resolve(process.env.MONITORING_POINTS_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'monitoringPoints.json');
    const database = JSON.parse(await readFile(file, 'utf8')) as {
      monitoringPoints: MonitoringPointRecord[];
    };
    return database.monitoringPoints ?? [];
  }

  private assertMonitoringPointsExist(
    points: MonitoringPointRecord[],
    monitoringPointIds: string[],
  ) {
    if (monitoringPointIds.length === 0) {
      throw new ConflictException('Rules must reference at least one monitoring point');
    }

    for (const monitoringPointId of monitoringPointIds) {
      const point = points.find((item) => item.id === monitoringPointId);
      if (!point || point.status === 'DELETED' || !point.enabled) {
        throw new ConflictException(
          `Monitoring point does not exist or is disabled: ${monitoringPointId}`,
        );
      }
    }
  }

  private assertUniqueCode(rules: RuleSummaryRecord[], code: string, currentId?: string) {
    if (rules.some((rule) => rule.code === code.trim() && rule.id !== currentId)) {
      throw new ConflictException('Rule code already exists');
    }
  }

  private findRule(database: RulesDatabase, id: string) {
    const rule = database.rules.find((item) => item.id === id);
    if (!rule) {
      throw new NotFoundException(`Rule not found: ${id}`);
    }
    return rule;
  }

  private findVersion(database: RulesDatabase, id: string) {
    const version = database.ruleVersions.find((item) => item.id === id);
    if (!version) {
      throw new NotFoundException(`Rule version not found: ${id}`);
    }
    return version;
  }

  private appendAuditLog(
    database: RulesDatabase,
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
      resourceType: 'AlarmRule',
      resourceId,
      requestId: context.requestId ?? null,
      ipAddress: context.ipAddress ?? null,
      before,
      after,
      metadata: {},
      occurredAt: new Date().toISOString(),
    });
  }

  private async readDatabase(): Promise<RulesDatabase> {
    try {
      return JSON.parse(await readFile(this.databaseFilePath, 'utf8')) as RulesDatabase;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return {
          rules: [],
          ruleVersions: [],
          auditLogs: [],
        };
      }
      throw error;
    }
  }

  private async writeDatabase(database: RulesDatabase) {
    await writeFile(this.databaseFilePath, `${JSON.stringify(database, null, 2)}\n`, 'utf8');
  }

  private get databaseFilePath(): string {
    return process.env.RULES_DB_FILE
      ? resolve(process.env.RULES_DB_FILE)
      : resolve(process.cwd(), 'src', 'data', 'rules-db.json');
  }
}

export type {
  CreateRuleInput,
  PublishedRuleRecord,
  RuleSummaryRecord,
  RuleVersionRecord,
  RulesDatabase,
  UpdateRuleInput,
};
