import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionKey } from '@repo/shared-types';
import {
  IS_PUBLIC_KEY,
  REQUIRE_PERMISSIONS_KEY,
  type AuthenticatedRequestUser,
} from '../decorators/auth.decorators';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredPermissions = this.reflector.getAllAndOverride<PermissionKey[] | undefined>(
      REQUIRE_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    // Default deny if endpoint is not public and has no permission metadata unless explicitly empty []
    if (requiredPermissions === undefined) {
      throw new ForbiddenException('Endpoint permission policy is not configured.');
    }

    if (requiredPermissions.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<{ user?: AuthenticatedRequestUser }>();
    const user = req.user;
    if (!user || !user.active) {
      throw new ForbiddenException('Insufficient permissions.');
    }

    const granted = new Set<PermissionKey>(user.permissions);
    const hasAll = requiredPermissions.every((perm) => granted.has(perm));
    if (!hasAll) {
      throw new ForbiddenException('You do not have permission to perform this action.');
    }

    return true;
  }
}
