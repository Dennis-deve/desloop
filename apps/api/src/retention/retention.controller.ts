import { Controller, Get, HttpCode, Ip, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { RetentionService } from './retention.service';

/** Platform admin only. Preview first; running removes rows for good. */
@Roles('platform_admin')
@Controller('admin/retention')
export class RetentionController {
  constructor(private readonly r: RetentionService) {}
  @Get() preview() { return this.r.preview(); }
  @Throttle({ default: { limit: 3, ttl: 60_000 } }) @HttpCode(200) @Post('run')
  run(@CurrentUser() u: AuthUser, @Ip() ip: string) { return this.r.run(u.id, ip); }
}
