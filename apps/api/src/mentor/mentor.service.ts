import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { AiLimitsService } from '../governance/ai-limits.service';
import { createHmac } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config';
import { ContentService } from '../content/content.service';
import { DatabaseService } from '../db/database.service';
import type { Lesson } from '../content/content.types';
import { AskDto } from './mentor.schemas';
import { pickHint } from './hints';
import { SafeguardingService } from '../staff/safeguarding.service';

export interface MentorAnswer {
  text: string;
  source: string;
  degraded: boolean;
  safety: boolean;
}

@Injectable()
export class MentorService {
  private readonly log = new Logger(MentorService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly audit: AuditService,
    private readonly content: ContentService,
    private readonly db: DatabaseService,
    private readonly safeguarding: SafeguardingService,
    private readonly limits: AiLimitsService,
  ) {}

  /** A stable pseudonym for the AI service's daily limits. The real student id never leaves the API. */
  studentRef(studentId: string): string {
    return createHmac('sha256', this.cfg.jwtSecret).update(`ai-ref:${studentId}`).digest('hex').slice(0, 32);
  }

  async ask(studentId: string, dto: AskDto, ip?: string): Promise<MentorAnswer> {
    let lesson: Lesson | undefined;
    if (dto.lessonId) {
      try {
        lesson = (await this.content.lesson(dto.lessonId)).lesson;
      } catch {
        lesson = undefined; // unknown lesson id: carry on without it
      }
    }

    try { await this.limits.reserve(studentId, 'mentor'); } catch (e) {
      if (e instanceof HttpException) return { text: e.message, source: 'limit', degraded: true, safety: false };
      throw e;
    }
    let answer: MentorAnswer;
    try {
      answer = await this.callService(studentId, dto, lesson);
    } catch (err) {
      this.log.warn(`AI service unavailable: ${(err as Error).message}`);
      // The explainer always has something true to say: the lesson's own authored text.
      answer = dto.agent === 'explain' && lesson
        ? { text: authoredExplanation(lesson, dto.stepIndex), source: 'lesson', degraded: true, safety: false }
        : { text: pickHint(dto.topic, dto.question.length), source: 'hint', degraded: true, safety: false };
    }

    if (answer.safety) {
      // The wellbeing check fired. Open a case for a person to follow up. What the child typed is not kept.
      const b = (await this.db.query<{ age_band: string | null }>('select age_band from users where id = $1', [studentId])).rows[0]?.age_band;
      await this.safeguarding.distress(studentId, (b as any) ?? 'adult', 'the AI mentor');
    }
    // Record that a question was asked, never what it said.
    await this.audit.log({ actorId: studentId, action: 'mentor.ask', ip, meta: { agent: dto.agent, source: answer.source, safety: answer.safety } });
    return answer;
  }

  private async callService(studentId: string, dto: AskDto, lesson?: Lesson): Promise<MentorAnswer> {
    if (!this.cfg.aiServiceUrl) throw new Error('AI_SERVICE_URL is not set');
    const explain = dto.agent === 'explain';
    const step = lesson && dto.stepIndex !== undefined ? lesson.steps[dto.stepIndex] : undefined;
    const ageBand = (await this.db.query<{ age_band: string | null }>('select age_band from users where id = $1', [studentId])).rows[0]?.age_band ?? undefined;
    const res = await fetch(`${this.cfg.aiServiceUrl}/mentor/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) },
      body: JSON.stringify({
        student_ref: this.studentRef(studentId),
        question: dto.question || 'Why does this matter in real life, and what can I build with it?',
        agent: dto.agent,
        age_band: ageBand,
        concept: explain && step ? stepTitle(step) : undefined,
        facts: explain && lesson ? authoredFacts(lesson, step) : undefined,
        topic: dto.topic,
        code: dto.code,
        lesson_title: lesson?.title,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`AI service answered ${res.status}`);
    const body = (await res.json()) as { text: string; source: string; degraded: boolean; safety?: boolean };
    return { text: body.text, source: body.source, degraded: !!body.degraded, safety: !!body.safety };
  }
}

type AnyStep = Lesson['steps'][number];

function stepTitle(step: AnyStep): string {
  return step.type === 'quiz' ? step.question : step.title;
}

/** The authored text the AI must stay inside. Keeps explanations true and on topic. */
export function authoredFacts(lesson: Lesson, step?: AnyStep): string {
  const r = lesson.realLife;
  const lines = [`${r.whatItIs}`, `${r.whatItDoes}`, `Used in: ${r.whereUsed.join('; ')}.`, `You could build: ${r.youCouldBuild}`];
  if (step && 'why' in step) lines.push(`Why this step matters: ${step.why}`);
  return lines.join('\n');
}

/** What a learner sees when the AI is unavailable. Same facts, plain layout. */
export function authoredExplanation(lesson: Lesson, stepIndex?: number): string {
  const r = lesson.realLife;
  const step = stepIndex !== undefined ? lesson.steps[stepIndex] : undefined;
  const parts = [`What it is: ${r.whatItIs}`, `What it does: ${r.whatItDoes}`, `Where you see it: ${r.whereUsed.join(', ')}.`, `You could build: ${r.youCouldBuild}`];
  if (step && 'why' in step) parts.unshift(`Why this step matters: ${step.why}`);
  return parts.join('\n');
}
