import type {
  RuleDefinition,
} from './domain/rule-ast.js';
import {
  RuleEvaluator,
  type RuleEvaluationContext,
  type RuleEvaluationResult,
} from './domain/rule-evaluator.js';

export class RuleEvaluationProcessor {
  constructor(private readonly evaluator = new RuleEvaluator()) {}

  process(
    rule: RuleDefinition,
    context: RuleEvaluationContext,
  ): RuleEvaluationResult {
    return this.evaluator.evaluate(rule, context);
  }
}
