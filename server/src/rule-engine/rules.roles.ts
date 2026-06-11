import { SetMetadata } from '@nestjs/common';

export const RULES_ROLES_KEY = 'rules-roles';

export type RulesRole =
  | 'SYSTEM_ADMIN'
  | 'INTEGRATION_ENGINEER'
  | 'SAFETY_MANAGER'
  | 'DUTY_OPERATOR'
  | 'VIEWER';

export const RulesRoles = (...roles: RulesRole[]) => SetMetadata(RULES_ROLES_KEY, roles);
