import type {
  ComparisonOperator,
  CrossPointClause,
  EventSequenceCondition,
  RuleCondition,
  RuleDefinition,
} from './rule-ast.js';

type ScalarValue = number | string | boolean;

type PointSnapshot = {
  pointCode: string;
  value: ScalarValue;
  occurredAt: string;
};

type EventSnapshot = {
  eventCode: string;
  occurredAt: string;
};

type MaintenanceWindow = {
  id: string;
  startAt: string;
  endAt: string;
  reason?: string;
};

type RuleWindowState = {
  durationAnchors?: Record<string, string>;
};

type RuleEvaluationContext = {
  now: string;
  latestValues: Record<string, PointSnapshot>;
  telemetryHistory: Record<string, PointSnapshot[]>;
  eventHistory: EventSnapshot[];
  windowState: RuleWindowState;
  activeAlarm: boolean;
  maintenanceWindows: MaintenanceWindow[];
};

type RuleEvaluationResult = {
  matched: boolean;
  triggered: boolean;
  recovered: boolean;
  suppressed: boolean;
  suppressionReason?: string;
  windowState: RuleWindowState;
};

export class RuleEvaluator {
  evaluate(
    definition: RuleDefinition,
    context: RuleEvaluationContext,
  ): RuleEvaluationResult {
    const windowState: RuleWindowState = {
      durationAnchors: { ...(context.windowState.durationAnchors ?? {}) },
    };

    if (
      context.activeAlarm &&
      definition.recoveryCondition &&
      this.evaluateCondition(definition.recoveryCondition, 'recoveryCondition', context, windowState)
    ) {
      return {
        matched: false,
        triggered: false,
        recovered: true,
        suppressed: false,
        windowState,
      };
    }

    const matched = this.evaluateCondition(definition.condition, 'condition', context, windowState);
    const activeWindow = matched ? this.findActiveMaintenanceWindow(context.now, context.maintenanceWindows) : null;
    const suppressed = activeWindow !== null;

    return {
      matched,
      triggered: matched && !suppressed && !context.activeAlarm,
      recovered: false,
      suppressed,
      suppressionReason: activeWindow
        ? `Suppressed by maintenance window ${activeWindow.id}${activeWindow.reason ? `: ${activeWindow.reason}` : ''}`
        : undefined,
      windowState,
    };
  }

  private evaluateCondition(
    condition: RuleCondition,
    path: string,
    context: RuleEvaluationContext,
    windowState: RuleWindowState,
  ): boolean {
    switch (condition.type) {
      case 'comparison':
        return this.matchesComparison(
          condition.pointCode,
          condition.operator,
          condition.value,
          context.latestValues,
        );
      case 'group':
        return this.evaluateGroup(condition, path, context, windowState);
      case 'duration':
        return this.evaluateDuration(path, condition.seconds, windowState, context.now, true);
      case 'frequency':
        return this.evaluateFrequency(condition.pointCode, condition.operator, condition.value, condition.count, condition.windowSeconds, context);
      case 'rateOfChange':
        return this.evaluateRateOfChange(condition.pointCode, condition.operator, condition.delta, condition.windowSeconds, condition.basis, context);
      case 'crossPoint':
        return this.evaluateCrossPoint(condition.points, condition.operator, context);
      case 'eventSequence':
        return this.evaluateEventSequence(condition, context.eventHistory);
      default:
        return false;
    }
  }

  private evaluateGroup(
    condition: Extract<RuleCondition, { type: 'group' }>,
    path: string,
    context: RuleEvaluationContext,
    windowState: RuleWindowState,
  ): boolean {
    const durationChildren = condition.children.filter((child) => child.type === 'duration');
    const otherChildren = condition.children.filter((child) => child.type !== 'duration');

    if (condition.operator === 'AND' && durationChildren.length > 0) {
      const othersMatched = otherChildren.every((child, index) =>
        this.evaluateCondition(child, `${path}.children[${index}]`, context, windowState),
      );

      const requiredSeconds = Math.max(...durationChildren.map((child) => child.seconds));
      return this.evaluateDuration(path, requiredSeconds, windowState, context.now, othersMatched);
    }

    if (condition.operator === 'AND') {
      return condition.children.every((child, index) =>
        this.evaluateCondition(child, `${path}.children[${index}]`, context, windowState),
      );
    }

    return condition.children.some((child, index) =>
      this.evaluateCondition(child, `${path}.children[${index}]`, context, windowState),
    );
  }

  private evaluateDuration(
    path: string,
    requiredSeconds: number,
    windowState: RuleWindowState,
    now: string,
    baseMatched: boolean,
  ): boolean {
    const anchors = windowState.durationAnchors ?? {};
    windowState.durationAnchors = anchors;

    if (!baseMatched) {
      delete anchors[path];
      return false;
    }

    const anchor = anchors[path] ?? now;
    anchors[path] = anchor;

    return this.diffSeconds(anchor, now) >= requiredSeconds;
  }

  private evaluateFrequency(
    pointCode: string,
    operator: ComparisonOperator,
    value: ScalarValue,
    count: number,
    windowSeconds: number,
    context: RuleEvaluationContext,
  ): boolean {
    const samples = (context.telemetryHistory[pointCode] ?? []).filter(
      (sample) => this.diffSeconds(sample.occurredAt, context.now) <= windowSeconds,
    );

    const matches = samples.filter((sample) => this.compare(sample.value, operator, value));
    return matches.length >= count;
  }

  private evaluateRateOfChange(
    pointCode: string,
    operator: ComparisonOperator,
    delta: number,
    windowSeconds: number,
    basis: 'ABSOLUTE' | 'PERCENTAGE',
    context: RuleEvaluationContext,
  ): boolean {
    const samples = (context.telemetryHistory[pointCode] ?? [])
      .filter((sample) => this.diffSeconds(sample.occurredAt, context.now) <= windowSeconds)
      .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt));

    if (samples.length < 2 || typeof samples[0]?.value !== 'number' || typeof samples.at(-1)?.value !== 'number') {
      return false;
    }

    const first = samples[0].value as number;
    const last = samples.at(-1)!.value as number;
    const actualDelta = basis === 'PERCENTAGE'
      ? first === 0
        ? 0
        : ((last - first) / first) * 100
      : last - first;

    return this.compare(actualDelta, operator, delta);
  }

  private evaluateCrossPoint(
    clauses: CrossPointClause[],
    operator: 'AND' | 'OR',
    context: RuleEvaluationContext,
  ): boolean {
    const matches = clauses.map((clause) =>
      this.matchesComparison(clause.pointCode, clause.operator, clause.value, context.latestValues),
    );

    return operator === 'AND' ? matches.every(Boolean) : matches.some(Boolean);
  }

  private evaluateEventSequence(
    condition: EventSequenceCondition,
    eventHistory: EventSnapshot[],
  ): boolean {
    const ordered = [...eventHistory].sort((left, right) => left.occurredAt.localeCompare(right.occurredAt));
    let cursor = -1;
    let previousOccurredAt: string | null = null;

    for (const step of condition.steps) {
      const matchIndex = ordered.findIndex((event, index) => {
        if (index <= cursor || event.eventCode !== step.eventCode) {
          return false;
        }
        if (!previousOccurredAt) {
          return true;
        }
        return this.diffSeconds(previousOccurredAt, event.occurredAt) <= step.withinSeconds;
      });

      if (matchIndex === -1) {
        return false;
      }

      cursor = matchIndex;
      previousOccurredAt = ordered[matchIndex].occurredAt;
    }

    return true;
  }

  private matchesComparison(
    pointCode: string,
    operator: ComparisonOperator,
    expectedValue: ScalarValue,
    latestValues: Record<string, PointSnapshot>,
  ): boolean {
    const sample = latestValues[pointCode];
    if (!sample) {
      return false;
    }
    return this.compare(sample.value, operator, expectedValue);
  }

  private compare(left: ScalarValue, operator: ComparisonOperator, right: ScalarValue): boolean {
    switch (operator) {
      case '>':
        return left > right;
      case '>=':
        return left >= right;
      case '<':
        return left < right;
      case '<=':
        return left <= right;
      case '=':
        return left === right;
      case '!=':
        return left !== right;
      default:
        return false;
    }
  }

  private findActiveMaintenanceWindow(
    now: string,
    maintenanceWindows: MaintenanceWindow[],
  ): MaintenanceWindow | null {
    return maintenanceWindows.find(
      (window) => now >= window.startAt && now <= window.endAt,
    ) ?? null;
  }

  private diffSeconds(from: string, to: string): number {
    return (Date.parse(to) - Date.parse(from)) / 1000;
  }
}

export type {
  EventSnapshot,
  MaintenanceWindow,
  PointSnapshot,
  RuleEvaluationContext,
  RuleEvaluationResult,
  RuleWindowState,
};
