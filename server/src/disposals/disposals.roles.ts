import { SetMetadata } from '@nestjs/common';

export const DISPOSALS_ROLES_KEY = 'disposals-roles';

export type DisposalsRole =
  | 'SYSTEM_ADMIN'
  | 'INTEGRATION_ENGINEER'
  | 'SAFETY_MANAGER'
  | 'DUTY_OPERATOR'
  | 'VIEWER';

export const DisposalsRoles = (...roles: DisposalsRole[]) =>
  SetMetadata(DISPOSALS_ROLES_KEY, roles);
