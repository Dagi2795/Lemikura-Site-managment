import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import {
  ALLOW_MUST_CHANGE_PASSWORD_KEY,
  IS_PUBLIC_KEY,
  type AuthenticatedRequestUser,
} from '../decorators/auth.decorators';
import { AuthorizationCacheService } from '../rbac/authorization-cache.service';

export interface AccessJwtPayload {
  sub: string;
  tv: number;
  type: 'access';
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly authCache: AuthorizationCacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: AuthenticatedRequestUser;
    }>();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authentication required.');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    let payload: AccessJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessJwtPayload>(token, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token.');
    }

    if (payload.type !== 'access' || !payload.sub) {
      throw new UnauthorizedException('Invalid token type.');
    }

    const state = await this.authCache.resolveUserAuthState(payload.sub);
    if (!state || !state.active) {
      throw new UnauthorizedException('Account is inactive or unavailable.');
    }

    if (state.tokenVersion !== payload.tv) {
      throw new UnauthorizedException('Session has been revoked.');
    }

    const allowMustChange = this.reflector.getAllAndOverride<boolean>(
      ALLOW_MUST_CHANGE_PASSWORD_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (state.mustChangePassword && !allowMustChange) {
      throw new ForbiddenException({
        code: 'MUST_CHANGE_PASSWORD',
        message: 'You must change your temporary password before accessing this resource.',
      });
    }

    req.user = {
      id: state.id,
      fullName: state.fullName,
      email: state.email,
      phoneE164: state.phoneE164,
      active: state.active,
      mustChangePassword: state.mustChangePassword,
      tokenVersion: state.tokenVersion,
      roles: state.roles,
      permissions: state.permissions,
    };
    return true;
  }
}
