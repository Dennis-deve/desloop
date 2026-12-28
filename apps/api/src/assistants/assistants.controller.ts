import { Body, Controller, HttpCode, Inject, Param, ParseUUIDPipe, Post, Res, ServiceUnavailableException } from '@nestjs/common';
import type { Response } from 'express';
import { APP_CONFIG, AppConfig } from '../config';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser, Roles } from '../auth/decorators';
import { AuthUser } from '../auth/auth.types';
import { Staff } from '../staff/staff.guard';
import { ZodPipe } from '../common/zod.pipe';
import { RequiresModule } from '../modules/requires-module';
import { AssistantsService } from './assistants.service';

const listingHelp = z.object({ title: z.string().trim().min(3).max(80), description: z.string().trim().min(10).max(1000) });
const video = z.object({ title: z.string().trim().min(3).max(120), ageBand: z.enum(['7-12', '13-17', 'adult']), text: z.string().trim().min(20).max(5000) });
const speak = z.object({ text: z.string().trim().min(1).max(600) });
const role = z.object({ role: z.string().trim().min(10).max(600) });
const LIMIT = { default: { limit: 10, ttl: 60_000 } };

@Controller('assist')
export class AssistantsController {
  constructor(private readonly a: AssistantsService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}
  @RequiresModule('social') @Staff('moderator') @Throttle(LIMIT) @HttpCode(200) @Post('community/:id') community(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.a.community(u.id, id); }
  @RequiresModule('marketplace') @Staff('moderator') @Throttle(LIMIT) @HttpCode(200) @Post('listing-review/:id') review(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.a.listingReview(u.id, id); }
  @RequiresModule('marketplace') @Throttle(LIMIT) @HttpCode(200) @Post('listing-help') help(@Body(new ZodPipe(listingHelp)) d: any) { return this.a.listingHelp(d.title, d.description); }
  @Roles('platform_admin') @Throttle(LIMIT) @HttpCode(200) @Post('video') video(@CurrentUser() u: AuthUser, @Body(new ZodPipe(video)) d: any) { return this.a.video(u.id, d); }
  /** The narrator for the video maker: the same Coqui voice the mentor uses. Answers 503 when no voice server is set, and the video then plays with the browser's own voice. */
  @Roles('platform_admin') @Throttle({ default: { limit: 40, ttl: 60_000 } }) @HttpCode(200) @Post('video/speak')
  async speakLine(@Body(new ZodPipe(speak)) d: { text: string }, @Res() res: Response) {
    if (!this.cfg.aiServiceUrl) throw new ServiceUnavailableException('Voice is not switched on yet');
    const r = await fetch(`${this.cfg.aiServiceUrl}/voice/speak`, { method: 'POST', headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) }, body: JSON.stringify({ text: d.text }), signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (!r || !r.ok) throw new ServiceUnavailableException('Voice is not available right now');
    res.setHeader('content-type', r.headers.get('content-type') ?? 'audio/wav');
    res.send(Buffer.from(await r.arrayBuffer()));
  }
  @RequiresModule('talent') @Throttle(LIMIT) @HttpCode(200) @Post('talent') talent(@CurrentUser() u: AuthUser, @Body(new ZodPipe(role)) d: any) { return this.a.talent(u.id, d.role); }
}
