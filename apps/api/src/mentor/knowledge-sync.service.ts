import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHash } from 'crypto';
import { APP_CONFIG, AppConfig } from '../config';
import { ContentService } from '../content/content.service';
import type { Lesson } from '../content/content.types';
import { ApprovedAnswersService } from './approved-answers.service';

const EVERY_MS = 15 * 60_000;

/** Plain text of a lesson for the AI mentor to search: what it teaches, why it matters, and what its quizzes say. */
export function lessonText(l: Lesson): string {
  const parts: string[] = [`${l.realLife.whatItIs} ${l.realLife.whatItDoes} Used in: ${l.realLife.whereUsed.join(', ')}. You could build: ${l.realLife.youCouldBuild}`];
  for (const s of l.steps) {
    if (s.type === 'read') parts.push(`${s.title}. ${s.body} ${s.why}`);
    else if (s.type === 'try') parts.push(`${s.title}. ${s.instructions} ${s.why}`);
    else if (s.type === 'quiz') parts.push(`${s.question} ${s.explain}`);
    else if (s.type === 'practical') parts.push(`${s.title}. ${s.brief} ${s.options.map((o) => o.steps.join(' ')).join(' ')} ${s.why}`);
    else if (s.type === 'video') parts.push(`${s.title}. ${s.transcript} ${s.why}`);
  }
  return parts.join('\n');
}

/** Keeps the AI service's lesson knowledge current. Only approved lessons are sent, never anything about a learner. */
@Injectable()
export class KnowledgeSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(KnowledgeSyncService.name);
  private timer?: NodeJS.Timeout;
  private lastHash = '';
  /** What the last attempt did, so the admin Watch can tell when lessons are not reaching the AI. */
  readonly state: { lastOkAt: Date | null; lastError: string | null; lastErrorAt: Date | null } = { lastOkAt: null, lastError: null, lastErrorAt: null };
  fetcher: typeof fetch = (...a) => fetch(...a);
  constructor(private readonly content: ContentService, private readonly approved: ApprovedAnswersService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || !this.cfg.aiServiceUrl) return;
    setTimeout(() => void this.sync().catch(() => undefined), 20_000).unref();
    this.timer = setInterval(() => void this.sync().catch((e) => this.log.warn(`Knowledge sync failed: ${(e as Error).message}`)), EVERY_MS);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Returns true when something was sent. Skips quietly when nothing changed or the AI service is not set. */
  async sync(): Promise<boolean> {
    try {
      const sent = await this.push();
      this.state.lastOkAt = new Date(); this.state.lastError = null;
      return sent;
    } catch (e) {
      this.state.lastError = (e as Error).message; this.state.lastErrorAt = new Date();
      throw e;
    }
  }

  private async push(): Promise<boolean> {
    if (!this.cfg.aiServiceUrl) return false;
    const docs = [
      ...this.content.all().map((l) => ({ id: l.id, title: l.title.slice(0, 120), text: lessonText(l).slice(0, 4000) })),
      ...(await this.approved.docs()),
    ].slice(0, 500);
    const hash = createHash('sha256').update(JSON.stringify(docs)).digest('hex');
    if (hash === this.lastHash) return false;
    const r = await this.fetcher(`${this.cfg.aiServiceUrl}/knowledge/sync`, {
      method: 'POST', headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) },
      body: JSON.stringify({ docs }), signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`AI service answered ${r.status}`);
    this.lastHash = hash;
    return true;
  }
}
