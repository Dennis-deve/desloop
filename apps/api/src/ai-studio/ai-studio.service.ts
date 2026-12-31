import { Inject, Injectable, Logger, HttpException } from '@nestjs/common';
import { AiLimitsService } from '../governance/ai-limits.service';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config';
import { MentorService } from '../mentor/mentor.service';
import { DatabaseService } from '../db/database.service';
import { SafeguardingService } from '../staff/safeguarding.service';
import { ChatDto } from './ai-studio.schemas';

export interface ChatAnswer { text: string; degraded: boolean; safety: boolean }

@Injectable()
export class AiStudioService {
  private readonly log = new Logger(AiStudioService.name);
  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig, private readonly audit: AuditService, private readonly mentor: MentorService, private readonly db: DatabaseService, private readonly safeguarding: SafeguardingService, private readonly limits: AiLimitsService) {}

  async chat(studentId: string, dto: ChatDto, ip?: string): Promise<ChatAnswer> {
    try { await this.limits.reserve(studentId, 'playground'); } catch (e) {
      if (e instanceof HttpException) return { text: e.message, degraded: true, safety: false };
      throw e;
    }
    let answer: ChatAnswer;
    try {
      if (!this.cfg.aiServiceUrl) throw new Error('AI_SERVICE_URL is not set');
      const res = await fetch(`${this.cfg.aiServiceUrl}/mentor/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) },
        body: JSON.stringify({ student_ref: this.mentor.studentRef(studentId), question: dto.message, agent: 'playground', persona: dto.persona || undefined, topic: 'ai' }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`AI service answered ${res.status}`);
      const b = (await res.json()) as { text: string; degraded: boolean; safety?: boolean };
      answer = { text: b.text, degraded: !!b.degraded, safety: !!b.safety };
    } catch (err) {
      this.log.warn(`AI unavailable: ${(err as Error).message}`);
      // Honest: a helper that cannot think says so. We never pretend a canned line is the learner's helper talking.
      answer = { text: 'Your helper is resting right now. Try again in a little while.', degraded: true, safety: false };
    }
    if (answer.safety) {
      const b = (await this.db.query<{ age_band: string | null }>('select age_band from users where id = $1', [studentId])).rows[0]?.age_band;
      await this.safeguarding.distress(studentId, (b as any) ?? 'adult', 'AI Studio');
    }
    await this.audit.log({ actorId: studentId, action: 'ai-studio.chat', ip, meta: { degraded: answer.degraded, safety: answer.safety } });
    return answer;
  }
}
