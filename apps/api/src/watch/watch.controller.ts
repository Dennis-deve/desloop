import { Body, Controller, Get, HttpCode, Ip, Param, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { askSchema, snoozeSchema, WatchService, watchSettingsSchema } from './watch.service';

/** AI Watch: read-only monitoring for platform admins. It reports and advises; it never changes anything itself. */
@Roles('platform_admin')
@Controller('admin/watch')
export class WatchController {
  constructor(private readonly watch: WatchService) {}

  @Get() overview() { return this.watch.overview(); }
  @Get('summary') summary() { return this.watch.summary(); }
  @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('run') run() { return this.watch.run().then(() => this.watch.overview()); }
  @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('findings/:key/explain')
  explain(@CurrentUser() u: AuthUser, @Param('key') key: string) { return this.watch.explain(decodeURIComponent(key), u.id); }
  @HttpCode(200) @Post('findings/:key/snooze')
  snooze(@CurrentUser() u: AuthUser, @Param('key') key: string, @Body(new ZodPipe(snoozeSchema)) d: { hours: number }, @Ip() ip: string) { return this.watch.snooze(u.id, decodeURIComponent(key), d.hours, ip); }
  @HttpCode(200) @Post('findings/:key/reopen')
  reopen(@CurrentUser() u: AuthUser, @Param('key') key: string, @Ip() ip: string) { return this.watch.reopen(u.id, decodeURIComponent(key), ip); }
  @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('ask')
  ask(@CurrentUser() u: AuthUser, @Body(new ZodPipe(askSchema)) d: { question: string }) { return this.watch.ask(u.id, d.question); }
  @Put('settings') settings(@CurrentUser() u: AuthUser, @Body(new ZodPipe(watchSettingsSchema)) d: { emailAlerts: boolean }, @Ip() ip: string) { return this.watch.setSettings(u.id, d, ip); }
}
