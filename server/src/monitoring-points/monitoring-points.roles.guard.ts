import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  MONITORING_POINT_ROLES_KEY,
  type MonitoringPointRole,
} from './monitoring-points.roles.js';

@Injectable()
export class MonitoringPointRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<MonitoringPointRole[]>(
      MONITORING_POINT_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    const userRole = request.headers['x-user-role'];

    if (typeof userRole !== 'string' || !requiredRoles.includes(userRole as MonitoringPointRole)) {
      throw new ForbiddenException('Forbidden resource');
    }

    return true;
  }
}
