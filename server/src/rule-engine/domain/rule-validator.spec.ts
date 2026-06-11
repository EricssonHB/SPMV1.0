import {
  type RuleCondition,
  type RuleDefinition,
} from './rule-ast.js';
import { RuleValidator } from './rule-validator.js';

function validRule(condition: RuleCondition): RuleDefinition {
  return {
    code: 'RULE-TEMP-001',
    name: 'reactor temperature high',
    sourceType: 'DEVICE',
    severity: 'HIGH',
    condition,
  };
}

describe('RuleValidator', () => {
  const validator = new RuleValidator();

  it('accepts nested comparison and duration groups', () => {
    const result = validator.validate(
      validRule({
        type: 'group',
        operator: 'AND',
        children: [
          {
            type: 'comparison',
            pointCode: 'TEMP-R102',
            operator: '>=',
            value: 85,
          },
          {
            type: 'duration',
            seconds: 30,
          },
        ],
      }),
    );

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('accepts frequency, rate-of-change, cross-point, and event-sequence conditions', () => {
    const result = validator.validate(
      validRule({
        type: 'group',
        operator: 'OR',
        children: [
          {
            type: 'frequency',
            pointCode: 'TEMP-R102',
            operator: '>=',
            value: 90,
            count: 3,
            windowSeconds: 60,
          },
          {
            type: 'rateOfChange',
            pointCode: 'PRESS-T201',
            operator: '>=',
            delta: 15,
            windowSeconds: 10,
            basis: 'ABSOLUTE',
          },
          {
            type: 'crossPoint',
            operator: 'AND',
            points: [
              {
                pointCode: 'TEMP-R102',
                operator: '>=',
                value: 85,
              },
              {
                pointCode: 'PRESS-T201',
                operator: '>=',
                value: 120,
              },
            ],
          },
          {
            type: 'eventSequence',
            steps: [
              { eventCode: 'A', withinSeconds: 60 },
              { eventCode: 'B', withinSeconds: 120 },
            ],
          },
        ],
      }),
    );

    expect(result.valid).toBe(true);
  });

  it('rejects unknown operators, malformed groups, and embedded scripts', () => {
    const result = validator.validate(
      validRule({
        type: 'group',
        operator: 'XOR',
        children: [
          {
            type: 'comparison',
            pointCode: 'TEMP-R102',
            operator: 'eval',
            value: 'process.exit(1)',
          } as unknown as RuleCondition,
        ],
      } as unknown as RuleCondition),
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('group.operator'),
        expect.stringContaining('comparison.operator'),
        expect.stringContaining('script'),
      ]),
    );
  });

  it('rejects missing point references and invalid numeric windows', () => {
    const result = validator.validate(
      validRule({
        type: 'group',
        operator: 'AND',
        children: [
          {
            type: 'comparison',
            pointCode: '',
            operator: '>=',
            value: 85,
          },
          {
            type: 'frequency',
            pointCode: 'TEMP-R102',
            operator: '>=',
            value: 90,
            count: 0,
            windowSeconds: -1,
          },
          {
            type: 'eventSequence',
            steps: [{ eventCode: '', withinSeconds: 0 }],
          },
        ],
      }),
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('comparison.pointCode'),
        expect.stringContaining('frequency.count'),
        expect.stringContaining('frequency.windowSeconds'),
        expect.stringContaining('eventSequence.steps[0].eventCode'),
        expect.stringContaining('eventSequence.steps[0].withinSeconds'),
      ]),
    );
  });
});
