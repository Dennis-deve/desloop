import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../db/database.service';
import { createHash } from 'node:crypto';
import { lessonSchema, Lesson } from './content.types';
import { CONTENT_VERSION, LESSONS } from './lessons';

const REFRESH_MS = 30_000;

/** Built-in lessons plus lessons a human approved in the studio. Reloads from the database so every API instance converges. */
@Injectable()
export class ContentService {
  private readonly log = new Logger(ContentService.name);
  private readonly builtIn: Lesson[];
  private lessons: Lesson[];
  private publishedCount = 0;
  private loadedAt = 0;
  private readonly etags = new Map<string, string>();
  /** Set by the path module: decides which lessons a learner may open. */
  gate?: {
    check(userId: string, lesson: { id: string; course?: string }): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
    lockMap(userId: string): Promise<Map<string, string | null>>;
  };

  constructor(private readonly db: DatabaseService) {
    // Bad content must stop the server at startup, not break a learner's lesson.
    this.builtIn = LESSONS.map((l) => lessonSchema.parse(l));
    const ids = new Set(this.builtIn.map((l) => l.id));
    if (ids.size !== this.builtIn.length) throw new Error('Duplicate lesson id');
    this.lessons = [...this.builtIn].sort((a, b) => a.order - b.order);
    for (const l of this.lessons) this.etags.set(l.id, this.hash(l));
  }

  async onModuleInit() {
    await this.reload().catch((e) => this.log.warn(`Published lessons not loaded yet: ${(e as Error).message}`));
  }

  isBuiltIn(id: string) {
    return this.builtIn.some((l) => l.id === id);
  }

  /** Re-reads approved lessons. A published lesson that fails validation is skipped, never served. */
  async reload(): Promise<void> {
    const rows = (await this.db.query<{ content: unknown }>('select content from published_lessons')).rows;
    const extra: Lesson[] = [];
    for (const r of rows) {
      const parsed = lessonSchema.safeParse(r.content);
      if (parsed.success && !this.isBuiltIn(parsed.data.id)) extra.push(parsed.data);
      else this.log.error('Skipped an invalid published lesson');
    }
    this.lessons = [...this.builtIn, ...extra].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    this.etags.clear();
    for (const l of this.lessons) this.etags.set(l.id, this.hash(l));
    this.publishedCount = extra.length;
    this.loadedAt = Date.now();
  }

  private async fresh() {
    if (Date.now() - this.loadedAt < REFRESH_MS) return;
    this.loadedAt = Date.now(); // one reload at a time; a failure keeps what we have
    await this.reload().catch((e) => this.log.warn(`Reload failed: ${(e as Error).message}`));
  }

  private hash(v: unknown) {
    return `"${createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16)}"`;
  }

  /** Every lesson as loaded now (built-in and published). Used to feed the AI mentor's lesson knowledge. */
  all(): Lesson[] { return this.lessons; }

  async catalog(userId?: string) {
    await this.fresh();
    const locks = userId && this.gate ? await this.gate.lockMap(userId) : new Map<string, string | null>();
    return {
      contentVersion: CONTENT_VERSION + this.publishedCount,
      lessons: this.lessons.map((l) => ({
        id: l.id, title: l.title, track: l.track, order: l.order, minutes: l.minutes,
        stepCount: l.steps.length, etag: this.etags.get(l.id)!,
        course: l.course ?? 'web-start', locked: locks.get(l.id) ?? null, hasPractical: l.steps.some((s) => s.type === 'practical'),
      })),
    };
  }

  async lesson(id: string, userId?: string): Promise<{ lesson: Lesson; etag: string }> {
    await this.fresh();
    const lesson = this.lessons.find((l) => l.id === id);
    if (!lesson) throw new NotFoundException('Lesson not found');
    if (userId && this.gate) {
      const g = await this.gate.check(userId, lesson);
      if (!g.ok) throw new ForbiddenException({ message: g.message, code: g.code });
    }
    return { lesson, etag: this.etags.get(id)! };
  }
}
