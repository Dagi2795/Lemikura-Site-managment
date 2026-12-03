import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { APP_NAME, createHealthPayload, type HealthResponse } from '@repo/shared-types';
import { Public } from './common/decorators/auth.decorators';

@ApiTags('health')
@Controller()
export class AppController {
  @Get('health')
  @Public()
  getHealth(): HealthResponse {
    return createHealthPayload(`${APP_NAME}-backend`);
  }
}
