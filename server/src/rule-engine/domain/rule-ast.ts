export type ComparisonOperator = '>' | '>=' | '<' | '<=' | '=' | '!=';
export type GroupOperator = 'AND' | 'OR';
export type ChangeBasis = 'ABSOLUTE' | 'PERCENTAGE';
export type AlarmSourceType = 'DEVICE' | 'ENVIRONMENT' | 'VIDEO' | 'PERSONNEL' | 'SYSTEM';
export type AlarmSeverity = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type ComparisonCondition = {
  type: 'comparison';
  pointCode: string;
  operator: ComparisonOperator;
  value: number | string | boolean;
};

export type DurationCondition = {
  type: 'duration';
  seconds: number;
};

export type FrequencyCondition = {
  type: 'frequency';
  pointCode: string;
  operator: ComparisonOperator;
  value: number | string | boolean;
  count: number;
  windowSeconds: number;
};

export type RateOfChangeCondition = {
  type: 'rateOfChange';
  pointCode: string;
  operator: ComparisonOperator;
  delta: number;
  windowSeconds: number;
  basis: ChangeBasis;
};

export type CrossPointClause = {
  pointCode: string;
  operator: ComparisonOperator;
  value: number | string | boolean;
};

export type CrossPointCondition = {
  type: 'crossPoint';
  operator: GroupOperator;
  points: CrossPointClause[];
};

export type EventSequenceStep = {
  eventCode: string;
  withinSeconds: number;
};

export type EventSequenceCondition = {
  type: 'eventSequence';
  steps: EventSequenceStep[];
};

export type GroupCondition = {
  type: 'group';
  operator: GroupOperator;
  children: RuleCondition[];
};

export type RuleCondition =
  | ComparisonCondition
  | DurationCondition
  | FrequencyCondition
  | RateOfChangeCondition
  | CrossPointCondition
  | EventSequenceCondition
  | GroupCondition;

export type RuleDefinition = {
  code: string;
  name: string;
  sourceType: AlarmSourceType;
  severity: AlarmSeverity;
  condition: RuleCondition;
  recoveryCondition?: RuleCondition;
};
