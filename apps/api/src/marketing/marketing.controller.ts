import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { MarketingService, campaignSchema } from './marketing.service';

type Campaign = z.infer<typeof campaignSchema>;

@Controller()
export class MarketingController {
  constructor(private readonly m: MarketingService) {}

  @Roles('platform_admin') @Get('admin/campaigns') list() { return this.m.list(); }
  @Roles('platform_admin') @Get('admin/campaigns/audiences') audiences() { return this.m.audiences(); }
  @Roles('platform_admin') @Get('admin/campaigns/:id') get(@Param('id', ParseUUIDPipe) id: string) { return this.m.get(id); }
  @Roles('platform_admin') @HttpCode(201) @Post('admin/campaigns') create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(campaignSchema)) d: Campaign) { return this.m.create(d, u.id); }
  @Roles('platform_admin') @HttpCode(200) @Put('admin/campaigns/:id') update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(campaignSchema)) d: Campaign) { return this.m.update(id, d, u.id); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/campaigns/:id/preview') preview(@Param('id', ParseUUIDPipe) id: string) { return this.m.preview(id); }
  @Roles('platform_admin') @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('admin/campaigns/:id/test') test(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.m.test(id, u.id); }
  @Roles('platform_admin') @Throttle({ default: { limit: 3, ttl: 60_000 } }) @HttpCode(200) @Post('admin/campaigns/:id/send') send(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) { return this.m.send(id, u.id, ip); }

  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(200) @Post('unsubscribe')
  unsubscribe(@Body(new ZodPipe(z.object({ token: z.string().min(40).max(120) }).strict())) d: { token: string }) { return this.m.unsubscribe(d.token); }
}
