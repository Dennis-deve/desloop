import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req, Res, ServiceUnavailableException, BadRequestException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { APP_CONFIG, AppConfig } from '../config';
import { RequiresModule } from '../modules/requires-module';

const speakSchema = z.object({ text: z.string().trim().min(1).max(600), language: z.enum(['en', 'fr', 'tw', 'ee', 'ha', 'yo', 'sw']).optional() });

/** Talking to the mentor and hearing it back, through the Whisper and Coqui servers behind the AI service. Audio is passed through and never stored. */
@Roles('student')
@RequiresModule('ai-mentor')
@Controller('voice')
export class VoiceController {
  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  private async forward(path: string, init: RequestInit) {
    if (!this.cfg.aiServiceUrl) throw new ServiceUnavailableException('Voice is not switched on yet');
    const r = await fetch(`${this.cfg.aiServiceUrl}${path}`, {
      ...init, headers: { ...(init.headers as Record<string, string>), ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) }, signal: AbortSignal.timeout(30_000),
    }).catch(() => { throw new ServiceUnavailableException('The voice service did not answer'); });
    if (r.status === 400) throw new BadRequestException('That audio could not be used');
    if (!r.ok) throw new ServiceUnavailableException('Voice is not available right now');
    return r;
  }

  @Get('status') async status() {
    if (!this.cfg.aiServiceUrl) return { transcribe: false, speak: false };
    try { return await (await this.forward('/voice/status', {})).json(); } catch { return { transcribe: false, speak: false }; }
  }

  @Throttle({ default: { limit: 15, ttl: 60_000 } }) @HttpCode(200) @Post('transcribe')
  async transcribe(@Req() req: Request, @Query('language') language?: string) {
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) throw new BadRequestException('Send an audio clip');
    const q = language && /^[a-z]{2}$/.test(language) ? `?language=${language}` : '';
    const r = await this.forward(`/voice/transcribe${q}`, { method: 'POST', headers: { 'content-type': String(req.headers['content-type']) }, body: new Uint8Array(body) });
    return r.json();
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } }) @HttpCode(200) @Post('speak')
  async speak(@Body(new ZodPipe(speakSchema)) d: z.infer<typeof speakSchema>, @Res() res: Response) {
    const r = await this.forward('/voice/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
    res.setHeader('content-type', r.headers.get('content-type') ?? 'audio/wav');
    res.send(Buffer.from(await r.arrayBuffer()));
  }
}
