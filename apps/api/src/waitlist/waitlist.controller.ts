import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { Join, KINDS, WaitlistService, joinSchema, updateSchema } from './waitlist.service';

@Controller()
export class WaitlistController {
  constructor(private readonly w: WaitlistService) {}

  @Public() @Throttle({ default: { limit: 6, ttl: 60_000 } }) @HttpCode(200) @Post('waitlist')
  join(@Body(new ZodPipe(joinSchema)) d: Join, @Ip() ip: string) { return this.w.join(d, ip); }

  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get('waitlist/count')
  count() { return this.w.publicCount(); }

  @Roles('platform_admin') @Get('admin/waitlist')
  list(@Query('kind') kind?: string, @Query('status') status?: string, @Query('search') search?: string) {
    return this.w.list({ kind: (KINDS as readonly string[]).includes(kind ?? '') ? kind : undefined, status: status || undefined, search: search?.slice(0, 80) || undefined });
  }

  @Roles('platform_admin') @Get('admin/waitlist.csv')
  async csv(@Res() res: Response, @Query('kind') kind?: string) {
    res.setHeader('content-type', 'text/csv; charset=utf-8'); res.setHeader('content-disposition', 'attachment; filename="desloop-waitlist.csv"');
    res.send(await this.w.csv((KINDS as readonly string[]).includes(kind ?? '') ? kind : undefined));
  }

  @Roles('platform_admin') @Put('admin/waitlist/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateSchema)) d: { status?: string; notes?: string }, @CurrentUser() u: AuthUser, @Ip() ip: string) {
    return this.w.update(id, d as never, u.id, ip);
  }
}
