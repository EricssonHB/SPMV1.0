import type {
  ComparisonCondition,
  ComparisonOperator,
  CrossPointCondition,
  DurationCondition,
  EventSequenceCondition,
  FrequencyCondition,
  GroupCondition,
  GroupOperator,
  RateOfChangeCondition,
  RuleCondition,
  RuleDefinition,
} from './rule-ast.js';

type ValidationResult = {
  valid: boolean;
  errors: string[];
};

const comparisonOperators = new Set<ComparisonOperator>(['>', '>=', '<', '<=', '=', '!=']);
const groupOperators = new Set<GroupOperator>(['AND', 'OR']);
const bannedScriptTokens = ['process.', 'function', '=>', 'eval(', 'script', 'require('];

export class RuleValidator {
  validate(definition: RuleDefinition): ValidationResult {
    const errors: string[] = [];

    if (!definition.code.trim()) {
      errors.push('rule.code must be a non-empty string');
    }
    if (!definition.name.trim()) {
      errors.push('rule.name must be a non-empty string');
    }

    this.validateCondition(definition.condition, 'condition', errors);
    if (definition.recoveryCondition) {
      this.validateCondition(definition.recoveryCondition, 'recoveryCondition', errors);
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  private validateCondition(condition: RuleCondition, path: string, errors: string[]): void {
    switch (condition.type) {
      case 'group':
        this.validateGroup(condition, path, errors);
        return;
      case 'comparison':
        this.validateComparison(condition, path, errors);
        return;
      case 'duration':
        this.validateDuration(condition, path, errors);
        return;
      case 'frequency':
        this.validateFrequency(condition, path, errors);
        return;
      case 'rateOfChange':
        this.validateRateOfChange(condition, path, errors);
        return;
      case 'crossPoint':
        this.validateCrossPoint(condition, path, errors);
        return;
      case 'eventSequence':
        this.validateEventSequence(condition, path, errors);
        return;
      default:
        errors.push(`${path}.type must be one of the supported AST node types`);
    }
  }

  private validateGroup(condition: GroupCondition, path: string, errors: string[]): void {
    if (!groupOperators.has(condition.operator)) {
      errors.push(`${path}.group.operator must be AND or OR`);
    }
    if (!Array.isArray(condition.children) || condition.children.length === 0) {
      errors.push(`${path}.group.children must contain at least one child`);
      return;
    }
    condition.children.forEach((child, index) => {
      this.validateCondition(child, `${path}.children[${index}]`, errors);
    });
  }

  private validateComparison(condition: ComparisonCondition, path: string, errors: string[]): void {
    if (!condition.pointCode.trim()) {
      errors.push(`${path}.comparison.pointCode must be a non-empty string`);
    }
    if (!comparisonOperators.has(condition.operator)) {
      errors.push(`${path}.comparison.operator must be a supported comparison operator`);
    }
    this.rejectScriptLikeValue(condition.value, `${path}.comparison.value`, errors);
  }

  private validateDuration(condition: DurationCondition, path: string, errors: string[]): void {
    if (!Number.isFinite(condition.seconds) || condition.seconds <= 0) {
      errors.push(`${path}.duration.seconds must be a positive number`);
    }
  }

  private validateFrequency(condition: FrequencyCondition, path: string, errors: string[]): void {
    this.validateComparison(
      {
        type: 'comparison',
        pointCode: condition.pointCode,
        operator: condition.operator,
        value: condition.value,
      },
      path,
      errors,
    );
    if (!Number.isInteger(condition.count) || condition.count <= 0) {
      errors.push(`${path}.frequency.count must be a positive integer`);
    }
    if (!Number.isInteger(condition.windowSeconds) || condition.windowSeconds <= 0) {
      errors.push(`${path}.frequency.windowSeconds must be a positive integer`);
    }
  }

  private validateRateOfChange(
    condition: RateOfChangeCondition,
    path: string,
    errors: string[],
  ): void {
    if (!condition.pointCode.trim()) {
      errors.push(`${path}.rateOfChange.pointCode must be a non-empty string`);
    }
    if (!comparisonOperators.has(condition.operator)) {
      errors.push(`${path}.rateOfChange.operator must be a supported comparison operator`);
    }
    if (!Number.isFinite(condition.delta)) {
      errors.push(`${path}.rateOfChange.delta must be a finite number`);
    }
    if (!Number.isInteger(condition.windowSeconds) || condition.windowSeconds <= 0) {
      errors.push(`${path}.rateOfChange.windowSeconds must be a positive integer`);
    }
    if (!['ABSOLUTE', 'PERCENTAGE'].includes(condition.basis)) {
      errors.push(`${path}.rateOfChange.basis must be ABSOLUTE or PERCENTAGE`);
    }
  }

  private validateCrossPoint(condition: CrossPointCondition, path: string, errors: string[]): void {
    if (!groupOperators.has(condition.operator)) {
      errors.push(`${path}.crossPoint.operator must be AND or OR`);
    }
    if (!Array.isArray(condition.points) || condition.points.length < 2) {
      errors.push(`${path}.crossPoint.points must contain at least two point comparisons`);
      return;
    }
    condition.points.forEach((point, index) => {
      if (!point.pointCode.trim()) {
        errors.push(`${path}.crossPoint.points[${index}].pointCode must be a non-empty string`);
      }
      if (!comparisonOperators.has(point.operator)) {
        errors.push(`${path}.crossPoint.points[${index}].operator must be a supported comparison operator`);
      }
      this.rejectScriptLikeValue(
        point.value,
        `${path}.crossPoint.points[${index}].value`,
        errors,
      );
    });
  }

  private validateEventSequence(
    condition: EventSequenceCondition,
    path: string,
    errors: string[],
  ): void {
    if (!Array.isArray(condition.steps) || condition.steps.length < 2) {
      errors.push(`${path}.eventSequence.steps must contain at least two steps`);
    }

    if (!Array.isArray(condition.steps)) {
      return;
    }

    condition.steps.forEach((step, index) => {
      if (!step.eventCode.trim()) {
        errors.push(`${path}.eventSequence.steps[${index}].eventCode must be a non-empty string`);
      }
      if (!Number.isInteger(step.withinSeconds) || step.withinSeconds <= 0) {
        errors.push(`${path}.eventSequence.steps[${index}].withinSeconds must be a positive integer`);
      }
    });
  }

  private rejectScriptLikeValue(value: unknown, path: string, errors: string[]): void {
    if (typeof value !== 'string') {
      return;
    }

    const normalized = value.toLowerCase();
    if (bannedScriptTokens.some((token) => normalized.includes(token.toLowerCase()))) {
      errors.push(`${path} must not contain script-like content`);
    }
  }
}

export type { ValidationResult };
