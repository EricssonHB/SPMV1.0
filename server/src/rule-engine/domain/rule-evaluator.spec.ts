import type { RuleDefinition } from './rule-ast.js';
import {
  RuleEvaluator,
  type RuleEvaluationContext,
} from './rule-evaluator.js';

function buildRule(overrides: Partial<RuleDefinition> = {}): RuleDefinition {
  return {
    code: 'RULE-TEMP-HIGH',
    name: 'Temperature High',
    sourceType: 'DEVICE',
    severity: 'HIGH',
    condition: {
      type: 'comparison',
      pointCode: 'TEMP-001',
      operator: '>=',
      value: 85,
    },
    ...overrides,
  };
}

function buildContext(overrides: Partial<RuleEvaluationContext> = {}): RuleEvaluationContext {
  return {
    now: '2026-06-10T10:00:00.000Z',
    latestValues: {
      'TEMP-001': {
        pointCode: 'TEMP-001',
        value: 90,
        occurredAt: '2026-06-10T10:00:00.000Z',
      },
    },
    telemetryHistory: {
      'TEMP-001': [
        { pointCode: 'TEMP-001', value: 90, occurredAt: '2026-06-10T10:00:00.000Z' },
      ],
    },
    eventHistory: [],
    windowState: {},
    activeAlarm: false,
    maintenanceWindows: [],
    ...overrides,
  };
}

describe('RuleEvaluator', () => {
  const evaluator = new RuleEvaluator();

  it('triggers a threshold comparison when the latest point value satisfies the rule', () => {
    const result = evaluator.evaluate(buildRule(), buildContext());

    expect(result.matched).toBe(true);
    expect(result.triggered).toBe(true);
    expect(result.recovered).toBe(false);
    expect(result.suppressed).toBe(false);
  });

  it('evaluates nested AND and OR groups against the latest telemetry values', () => {
    const result = evaluator.evaluate(
      buildRule({
        condition: {
          type: 'group',
          operator: 'AND',
          children: [
            {
              type: 'comparison',
              pointCode: 'TEMP-001',
              operator: '>=',
              value: 85,
            },
            {
              type: 'group',
              operator: 'OR',
              children: [
                {
                  type: 'comparison',
                  pointCode: 'PRESS-001',
                  operator: '>=',
                  value: 120,
                },
                {
                  type: 'comparison',
                  pointCode: 'FLOW-001',
                  operator: '>=',
                  value: 30,
                },
              ],
            },
          ],
        },
      }),
      buildContext({
        latestValues: {
          'TEMP-001': {
            pointCode: 'TEMP-001',
            value: 90,
            occurredAt: '2026-06-10T10:00:00.000Z',
          },
          'PRESS-001': {
            pointCode: 'PRESS-001',
            value: 118,
            occurredAt: '2026-06-10T10:00:00.000Z',
          },
          'FLOW-001': {
            pointCode: 'FLOW-001',
            value: 35,
            occurredAt: '2026-06-10T10:00:00.000Z',
          },
        },
      }),
    );

    expect(result.triggered).toBe(true);
  });

  it('tracks duration state and only triggers after the condition stays true long enough', () => {
    const rule = buildRule({
      condition: {
        type: 'group',
        operator: 'AND',
        children: [
          {
            type: 'comparison',
            pointCode: 'TEMP-001',
            operator: '>=',
            value: 85,
          },
          {
            type: 'duration',
            seconds: 30,
          },
        ],
      },
    });

    const firstPass = evaluator.evaluate(
      rule,
      buildContext({
        now: '2026-06-10T10:00:00.000Z',
        latestValues: {
          'TEMP-001': {
            pointCode: 'TEMP-001',
            value: 90,
            occurredAt: '2026-06-10T10:00:00.000Z',
          },
        },
      }),
    );

    expect(firstPass.matched).toBe(false);
    expect(firstPass.triggered).toBe(false);
    expect(firstPass.windowState.durationAnchors).toEqual({
      'condition': '2026-06-10T10:00:00.000Z',
    });

    const secondPass = evaluator.evaluate(
      rule,
      buildContext({
        now: '2026-06-10T10:00:31.000Z',
        latestValues: {
          'TEMP-001': {
            pointCode: 'TEMP-001',
            value: 91,
            occurredAt: '2026-06-10T10:00:31.000Z',
          },
        },
        windowState: firstPass.windowState,
      }),
    );

    expect(secondPass.matched).toBe(true);
    expect(secondPass.triggered).toBe(true);
  });

  it('counts frequency within a sliding time window', () => {
    const result = evaluator.evaluate(
      buildRule({
        condition: {
          type: 'frequency',
          pointCode: 'TEMP-001',
          operator: '>=',
          value: 85,
          count: 3,
          windowSeconds: 60,
        },
      }),
      buildContext({
        telemetryHistory: {
          'TEMP-001': [
            { pointCode: 'TEMP-001', value: 84, occurredAt: '2026-06-10T09:58:45.000Z' },
            { pointCode: 'TEMP-001', value: 88, occurredAt: '2026-06-10T09:59:20.000Z' },
            { pointCode: 'TEMP-001', value: 90, occurredAt: '2026-06-10T09:59:40.000Z' },
            { pointCode: 'TEMP-001', value: 91, occurredAt: '2026-06-10T10:00:00.000Z' },
          ],
        },
      }),
    );

    expect(result.matched).toBe(true);
    expect(result.triggered).toBe(true);
  });

  it('evaluates rate of change using the oldest sample inside the configured window', () => {
    const result = evaluator.evaluate(
      buildRule({
        condition: {
          type: 'rateOfChange',
          pointCode: 'TEMP-001',
          operator: '>=',
          delta: 20,
          windowSeconds: 120,
          basis: 'ABSOLUTE',
        },
      }),
      buildContext({
        telemetryHistory: {
          'TEMP-001': [
            { pointCode: 'TEMP-001', value: 65, occurredAt: '2026-06-10T09:58:30.000Z' },
            { pointCode: 'TEMP-001', value: 90, occurredAt: '2026-06-10T10:00:00.000Z' },
          ],
        },
      }),
    );

    expect(result.triggered).toBe(true);
  });

  it('evaluates cross-point clauses using the latest values for each point', () => {
    const result = evaluator.evaluate(
      buildRule({
        condition: {
          type: 'crossPoint',
          operator: 'AND',
          points: [
            {
              pointCode: 'TEMP-001',
              operator: '>=',
              value: 85,
            },
            {
              pointCode: 'PRESS-001',
              operator: '>=',
              value: 120,
            },
          ],
        },
      }),
      buildContext({
        latestValues: {
          'TEMP-001': {
            pointCode: 'TEMP-001',
            value: 90,
            occurredAt: '2026-06-10T10:00:00.000Z',
          },
          'PRESS-001': {
            pointCode: 'PRESS-001',
            value: 125,
            occurredAt: '2026-06-10T10:00:00.000Z',
          },
        },
      }),
    );

    expect(result.triggered).toBe(true);
  });

  it('matches event sequence steps in order within the configured step windows', () => {
    const result = evaluator.evaluate(
      buildRule({
        condition: {
          type: 'eventSequence',
          steps: [
            { eventCode: 'TEMP_HIGH', withinSeconds: 60 },
            { eventCode: 'PRESS_HIGH', withinSeconds: 120 },
            { eventCode: 'GAS_HIGH', withinSeconds: 30 },
          ],
        },
      }),
      buildContext({
        now: '2026-06-10T10:02:00.000Z',
        eventHistory: [
          { eventCode: 'TEMP_HIGH', occurredAt: '2026-06-10T10:00:15.000Z' },
          { eventCode: 'PRESS_HIGH', occurredAt: '2026-06-10T10:01:00.000Z' },
          { eventCode: 'GAS_HIGH', occurredAt: '2026-06-10T10:01:20.000Z' },
        ],
      }),
    );

    expect(result.matched).toBe(true);
    expect(result.triggered).toBe(true);
  });

  it('emits recovery when an active alarm satisfies the independent recovery condition', () => {
    const result = evaluator.evaluate(
      buildRule({
        recoveryCondition: {
          type: 'comparison',
          pointCode: 'TEMP-001',
          operator: '<=',
          value: 75,
        },
      }),
      buildContext({
        activeAlarm: true,
        latestValues: {
          'TEMP-001': {
            pointCode: 'TEMP-001',
            value: 70,
            occurredAt: '2026-06-10T10:00:00.000Z',
          },
        },
      }),
    );

    expect(result.triggered).toBe(false);
    expect(result.recovered).toBe(true);
  });

  it('suppresses a matched rule during an active maintenance window', () => {
    const result = evaluator.evaluate(
      buildRule(),
      buildContext({
        maintenanceWindows: [
          {
            id: 'window-maint-001',
            startAt: '2026-06-10T09:30:00.000Z',
            endAt: '2026-06-10T10:30:00.000Z',
            reason: 'pump overhaul',
          },
        ],
      }),
    );

    expect(result.matched).toBe(true);
    expect(result.triggered).toBe(false);
    expect(result.suppressed).toBe(true);
    expect(result.suppressionReason).toContain('pump overhaul');
  });
});
