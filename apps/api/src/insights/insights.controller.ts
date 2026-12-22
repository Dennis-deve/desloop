import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Public, CurrentUser, Roles } from '../auth/decorators';
import { AuthUser } from '../auth/auth.types';
import { Throttle } from '@nestjs/throttler';
import { InsightsService } from './insights.service';

@Controller()
export class InsightsController {
  constructor(private readonly i: InsightsService) {}

  @Roles('student') @Get('certificates') certs(@CurrentUser() u: AuthUser) { return this.i.certificates(u.id); }
  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Get('verify/:code') verify(@Param('code') code: string) { return this.i.verify(code.slice(0, 12)); }

  @Get('notifications') list(@CurrentUser() u: AuthUser) { return this.i.notifications(u.id, u.role); }
  @HttpCode(200) @Post('notifications/:id/read') read(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.i.markRead(u.id, id); }
  @Roles('parent') @Get('insights/weekly/:childId') weekly(@CurrentUser() u: AuthUser, @Param('childId', ParseUUIDPipe) id: string) { return this.i.weekly(u.id, id); }
  @Roles('platform_admin') @Get('insights/founder') founder() { return this.i.founder(); }
  @Roles('platform_admin') @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('insights/brief') brief() { return this.i.brief(); }
}
