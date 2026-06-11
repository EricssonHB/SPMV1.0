import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { DISPOSALS_ROLES_KEY, type DisposalsRole } from './disposals.roles.js';

@Injectable()
export class DisposalsRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<DisposalsRole[]>(
      DISPOSALS_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    const userRole = request.headers['x-user-role'];

    if (typeof userRole !== 'string' || !requiredRoles.includes(userRole as DisposalsRole)) {
      throw new ForbiddenException('Forbidden resource');
    }

    return true;
  }
}
