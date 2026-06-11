import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { RULES_ROLES_KEY, type RulesRole } from './rules.roles.js';

@Injectable()
export class RulesRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RulesRole[]>(
      RULES_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    const userRole = request.headers['x-user-role'];

    if (typeof userRole !== 'string' || !requiredRoles.includes(userRole as RulesRole)) {
      throw new ForbiddenException('Forbidden resource');
    }

    return true;
  }
}
