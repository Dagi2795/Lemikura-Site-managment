import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { changePasswordSchema, loginSchema } from '@repo/validation';
import { z } from 'zod';
import {
  AllowMustChangePassword,
  CurrentUser,
  Public,
  RequirePermissions,
  type AuthenticatedRequestUser,
} from '../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthService } from './auth.service';

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required.'),
});

const logoutSchema = z.object({
  refreshToken: z.string().optional(),
});

@ApiTags('auth')
@Controller('api/v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  login(@Body(new ZodValidationPipe(loginSchema)) body: ReturnType<typeof loginSchema.parse>) {
    return this.authService.login(body.identifier, body.password);
  }

  @Post('refresh')
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  refresh(@Body(new ZodValidationPipe(refreshSchema)) body: { refreshToken: string }) {
    return this.authService.refresh(body.refreshToken);
  }

  @Post('logout')
  @ApiBearerAuth()
  @AllowMustChangePassword()
  @RequirePermissions()
  @HttpCode(HttpStatus.OK)
  logout(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(logoutSchema)) body: { refreshToken?: string },
  ) {
    return this.authService.logout(user.id, body.refreshToken);
  }

  @Post('change-password')
  @ApiBearerAuth()
  @AllowMustChangePassword()
  @RequirePermissions()
  @HttpCode(HttpStatus.OK)
  changePassword(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(changePasswordSchema))
    body: ReturnType<typeof changePasswordSchema.parse>,
  ) {
    return this.authService.changePassword(user.id, body.currentPassword, body.newPassword);
  }

  @Get('me')
  @ApiBearerAuth()
  @AllowMustChangePassword()
  @RequirePermissions()
  me(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.authService.toAuthUserDto(user);
  }
}
