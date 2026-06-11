import { SetMetadata } from '@nestjs/common';

export const MONITORING_POINT_ROLES_KEY = 'monitoring-point-roles';

export type MonitoringPointRole =
  | 'SYSTEM_ADMIN'
  | 'INTEGRATION_ENGINEER'
  | 'SAFETY_MANAGER'
  | 'DUTY_OPERATOR'
  | 'VIEWER';

export const MonitoringPointRoles = (...roles: MonitoringPointRole[]) =>
  SetMetadata(MONITORING_POINT_ROLES_KEY, roles);
