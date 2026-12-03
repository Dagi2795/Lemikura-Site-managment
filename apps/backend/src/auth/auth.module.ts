import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthorizationCacheService } from '../common/rbac/authorization-cache.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, AuthorizationCacheService],
  exports: [AuthService, AuthorizationCacheService, JwtModule],
})
export class AuthModule {}
