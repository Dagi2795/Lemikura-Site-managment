import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'node:crypto';
import type { AuthTokensResponse, AuthUserDto } from '@repo/shared-types';
import { isEmailLike, tryNormalizePhoneToE164 } from '@repo/validation';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedRequestUser } from '../common/decorators/auth.decorators';
import type { AccessJwtPayload } from '../common/guards/jwt-auth.guard';
import { AuthorizationCacheService } from '../common/rbac/authorization-cache.service';
import { PrismaService } from '../prisma/prisma.service';

const ACCESS_TOKEN_TTL_SECONDS = 900; // 15 minutes
const REFRESH_TOKEN_TTL_DAYS = 7;

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateTemporaryPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;
  const pick = (charset: string) => charset[crypto.randomInt(0, charset.length)]!;
  const chars = [pick(upper), pick(lower), pick(digits)];
  for (let i = chars.length; i < length; i += 1) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly authCache: AuthorizationCacheService,
    private readonly auditService: AuditService,
  ) {}

  async login(identifier: string, password: string): Promise<AuthTokensResponse> {
    const trimmed = identifier.trim();
    const byEmail = isEmailLike(trimmed);
    let user = null;

    if (byEmail) {
      user = await this.prisma.user.findUnique({
        where: { email: trimmed.toLowerCase() },
      });
    } else {
      const normalizedPhone = tryNormalizePhoneToE164(trimmed);
      if (normalizedPhone) {
        user = await this.prisma.user.findUnique({
          where: { phoneE164: normalizedPhone },
        });
      }
    }

    if (!user || !user.active || user.deletedAt) {
      await this.auditService.record({
        actorId: user?.id ?? null,
        action: 'AUTH_LOGIN_FAILURE',
        targetType: 'User',
        targetId: user?.id ?? null,
        outcome: 'FAILURE',
        reason: !user
          ? 'Unknown account identifier'
          : user.deletedAt
            ? 'Soft-deleted account'
            : 'Inactive account',
      });
      throw new UnauthorizedException('Invalid credentials.');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      await this.auditService.record({
        actorId: user.id,
        action: 'AUTH_LOGIN_FAILURE',
        targetType: 'User',
        targetId: user.id,
        outcome: 'FAILURE',
        reason: 'Invalid password',
      });
      throw new UnauthorizedException('Invalid credentials.');
    }

    const tokens = await this.issueSessionTokens(user.id);
    await this.auditService.record({
      actorId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      targetType: 'User',
      targetId: user.id,
      outcome: 'SUCCESS',
      metadata: { mustChangePassword: tokens.user.mustChangePassword },
    });
    return tokens;
  }

  async refresh(rawRefreshToken: string): Promise<AuthTokensResponse> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token is required.');
    }
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session) {
      throw new UnauthorizedException('Invalid refresh session.');
    }

    if (session.revokedAt) {
      // Reuse of a revoked refresh token triggers full session revocation for safety
      await this.revokeAllUserSessions(session.userId);
      await this.auditService.record({
        actorId: session.userId,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        targetType: 'RefreshSession',
        targetId: session.id,
        outcome: 'FAILURE',
        reason: 'Presented already-revoked refresh token; revoked all active sessions',
      });
      throw new UnauthorizedException('Session revoked. Please sign in again.');
    }

    if (session.expiresAt.getTime() <= Date.now() || !session.user.active || session.user.deletedAt) {
      await this.prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh session expired or account inactive.');
    }

    const newRawRefresh = crypto.randomBytes(48).toString('hex');
    const newHash = hashRefreshToken(newRawRefresh);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      const created = await tx.refreshSession.create({
        data: {
          userId: session.userId,
          tokenHash: newHash,
          expiresAt,
        },
      });
      await tx.refreshSession.update({
        where: { id: session.id },
        data: {
          revokedAt: new Date(),
          replacedById: created.id,
        },
      });
    });

    const userDto = await this.buildAuthUserDto(session.userId);
    const accessToken = await this.signAccessToken(session.userId, session.user.tokenVersion);

    return {
      accessToken,
      refreshToken: newRawRefresh,
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
      user: userDto,
    };
  }

  async logout(userId: string, rawRefreshToken?: string): Promise<{ success: boolean }> {
    if (rawRefreshToken) {
      const tokenHash = hashRefreshToken(rawRefreshToken);
      await this.prisma.refreshSession.updateMany({
        where: { userId, tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      await this.revokeAllUserSessions(userId);
    }

    await this.auditService.record({
      actorId: userId,
      action: 'AUTH_LOGOUT',
      targetType: 'User',
      targetId: userId,
    });

    return { success: true };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ success: boolean; mustChangePassword: boolean }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.active) {
      throw new UnauthorizedException('Account unavailable.');
    }

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      await this.auditService.record({
        actorId: userId,
        action: 'AUTH_PASSWORD_CHANGE_FAILURE',
        targetType: 'User',
        targetId: userId,
        outcome: 'FAILURE',
        reason: 'Current password did not match',
      });
      throw new BadRequestException('Current password is incorrect.');
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          mustChangePassword: false,
          tokenVersion: { increment: 1 },
        },
      });
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    this.authCache.invalidateUser(userId);

    await this.auditService.record({
      actorId: userId,
      action: 'AUTH_PASSWORD_CHANGED',
      targetType: 'User',
      targetId: userId,
      outcome: 'SUCCESS',
    });

    return { success: true, mustChangePassword: false };
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { tokenVersion: { increment: 1 } },
      });
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    this.authCache.invalidateUser(userId);
  }

  toAuthUserDto(user: AuthenticatedRequestUser): AuthUserDto {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phoneE164: user.phoneE164,
      active: user.active,
      mustChangePassword: user.mustChangePassword,
      roles: user.roles,
      permissions: user.permissions,
    };
  }

  private async issueSessionTokens(userId: string): Promise<AuthTokensResponse> {
    const rawRefreshToken = crypto.randomBytes(48).toString('hex');
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await this.prisma.refreshSession.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });

    this.authCache.invalidateUser(userId);
    const state = await this.authCache.resolveUserAuthState(userId);
    if (!state) {
      throw new UnauthorizedException('User state unavailable.');
    }

    const accessToken = await this.signAccessToken(userId, state.tokenVersion);
    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
      user: {
        id: state.id,
        fullName: state.fullName,
        email: state.email,
        phoneE164: state.phoneE164,
        active: state.active,
        mustChangePassword: state.mustChangePassword,
        roles: state.roles,
        permissions: state.permissions,
      },
    };
  }

  private async buildAuthUserDto(userId: string): Promise<AuthUserDto> {
    this.authCache.invalidateUser(userId);
    const state = await this.authCache.resolveUserAuthState(userId);
    if (!state) {
      throw new UnauthorizedException('User not found.');
    }
    return {
      id: state.id,
      fullName: state.fullName,
      email: state.email,
      phoneE164: state.phoneE164,
      active: state.active,
      mustChangePassword: state.mustChangePassword,
      roles: state.roles,
      permissions: state.permissions,
    };
  }

  private async signAccessToken(userId: string, tokenVersion: number): Promise<string> {
    const payload: AccessJwtPayload = {
      sub: userId,
      tv: tokenVersion,
      type: 'access',
    };
    return this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });
  }
}
