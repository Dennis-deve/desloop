import { Body, Controller, Get, HttpCode, Ip, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Throttle } from '@nestjs/throttler';
import { Public } from './decorators';
import { ZodPipe } from '../common/zod.pipe';
import { SsoService } from './sso.service';

const finishSchema = z.object({ code: z.string().min(20).max(100) });

@Controller('auth/sso')
export class SsoController {
  constructor(private readonly sso: SsoService) {}

  @Public() @Get('providers') providers() { return { providers: this.sso.providers() }; }

  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Get(':provider/start')
  start(@Param('provider') p: string, @Query('adult') adult?: string) { return this.sso.start(p, adult === '1'); }

  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Get(':provider/callback')
  async cb(@Param('provider') p: string, @Query('code') code: string | undefined, @Query('state') state: string | undefined, @Ip() ip: string, @Res() res: Response) {
    res.redirect(302, await this.sso.callback(p, code, state, ip));
  }
  /** Apple sends the browser back with a form post. */
  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Post(':provider/callback')
  async cbPost(@Param('provider') p: string, @Body() body: { code?: string; state?: string }, @Ip() ip: string, @Res() res: Response) {
    res.redirect(303, await this.sso.callback(p, body?.code, body?.state, ip));
  }

  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(200) @Post('finish')
  finish(@Body(new ZodPipe(finishSchema)) d: { code: string }, @Ip() ip: string) { return this.sso.finish(d.code, ip); }
}
