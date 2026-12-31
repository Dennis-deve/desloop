import { AiLimitsService } from '../governance/ai-limits.service';
import { BadGatewayException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config';
import { ContentService } from '../content/content.service';
import { Lesson, lessonSchema } from '../content/content.types';
import { DatabaseService } from '../db/database.service';
import { aiLessonSchema, GenerateDto } from './studio.schemas';

type Status = 'draft' | 'in_review' | 'approved' | 'rejected';

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'lesson';

const mapRow = (r: any) => ({
  id: r.id as string, track: r.track as string, status: r.status as Status, origin: r.origin as string,
  title: (r.content?.title ?? '') as string, content: r.content as Lesson, reviewNote: (r.review_note ?? null) as string | null,
  updatedAt: r.updated_at as string,
});

@Injectable()
export class StudioService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly content: ContentService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly limits: AiLimitsService,
  ) {}

  private async nextOrder(): Promise<number> {
    const { rows } = await this.db.query<{ m: number }>(
      `select greatest(coalesce((select max((content->>'order')::int) from lesson_drafts), 0),
                       coalesce((select max((content->>'order')::int) from published_lessons), 0), 100) as m`,
    );
    return rows[0].m + 10;
  }

  async generate(adminId: string, dto: GenerateDto, ip?: string) {
    if (!this.cfg.aiServiceUrl) throw new ServiceUnavailableException('The AI service is not configured');
    await this.limits.reserve(adminId, 'studio');
    let res: Response;
    try {
      res = await fetch(`${this.cfg.aiServiceUrl}/studio/draft`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) },
        body: JSON.stringify({ track: dto.track, topic: dto.topic, age_band: dto.ageBand, outline: dto.outline }),
        signal: AbortSignal.timeout(90_000),
      });
    } catch {
      throw new ServiceUnavailableException('The AI service could not be reached');
    }
    if (res.status === 503) throw new ServiceUnavailableException('No AI model is available right now. Try again later or write the lesson by hand.');
    if (!res.ok) throw new BadGatewayException('The AI did not produce a usable lesson. Try again with a clearer topic.');
    const body = (await res.json()) as { lesson: unknown };
    // The service validated it too, but this is the schema that protects learners.
    const parsed = aiLessonSchema.safeParse(body.lesson);
    if (!parsed.success) throw new BadGatewayException('The AI lesson failed the content rules. Try again.');
    const lesson: Lesson = { ...parsed.data, track: dto.track, id: `${slug(parsed.data.title)}-${randomBytes(2).toString('hex')}`, order: await this.nextOrder() };
    const row = await this.insert(adminId, lesson, 'ai');
    await this.audit.log({ actorId: adminId, action: 'studio.generate', entity: 'lesson_draft', entityId: row.id, ip, meta: { track: dto.track } });
    return row;
  }

  async create(adminId: string, lesson: Lesson, ip?: string) {
    if (this.content.isBuiltIn(lesson.id)) throw new ConflictException('That lesson id belongs to a built-in lesson');
    const row = await this.insert(adminId, lesson, 'manual');
    await this.audit.log({ actorId: adminId, action: 'studio.create', entity: 'lesson_draft', entityId: row.id, ip });
    return row;
  }

  /** Used by the course builder: stores an AI lesson (already checked against the schema) as a draft. */
  async addAiDraft(adminId: string, lesson: Omit<Lesson, 'id' | 'order'>, ip?: string) {
    const full: Lesson = { ...lesson, id: `${slug(lesson.title)}-${randomBytes(2).toString('hex')}`, order: await this.nextOrder() };
    const row = await this.insert(adminId, full, 'ai');
    await this.audit.log({ actorId: adminId, action: 'studio.generate', entity: 'lesson_draft', entityId: row.id, ip, meta: { track: lesson.track, course: lesson.course } });
    return row;
  }

  private async insert(adminId: string, lesson: Lesson, origin: 'ai' | 'manual') {
    const { rows } = await this.db.query(
      `insert into lesson_drafts (author_id, track, origin, content) values ($1, $2, $3, $4) returning *`,
      [adminId, lesson.track, origin, JSON.stringify(lesson)],
    );
    return mapRow(rows[0]);
  }

  async list() {
    const { rows } = await this.db.query(`select * from lesson_drafts order by updated_at desc limit 200`);
    return rows.map((r) => { const m = mapRow(r); return { id: m.id, title: m.title, track: m.track, status: m.status, origin: m.origin, updatedAt: m.updatedAt }; });
  }

  async get(id: string) {
    const { rows } = await this.db.query(`select * from lesson_drafts where id = $1`, [id]);
    if (!rows[0]) throw new NotFoundException('Draft not found');
    return mapRow(rows[0]);
  }

  async update(adminId: string, id: string, lesson: Lesson, ip?: string) {
    const cur = await this.get(id);
    if (cur.status === 'approved' || cur.status === 'in_review') throw new ConflictException('This draft is locked. Reject it to edit again.');
    if (this.content.isBuiltIn(lesson.id)) throw new ConflictException('That lesson id belongs to a built-in lesson');
    const { rows } = await this.db.query(
      `update lesson_drafts set content = $2, track = $3, status = 'draft', updated_at = now() where id = $1 returning *`,
      [id, JSON.stringify(lesson), lesson.track],
    );
    await this.audit.log({ actorId: adminId, action: 'studio.update', entity: 'lesson_draft', entityId: id, ip });
    return mapRow(rows[0]);
  }

  private async move(adminId: string, id: string, from: Status[], to: Status, action: string, ip?: string, note?: string) {
    const { rows } = await this.db.query(
      `update lesson_drafts set status = $3, review_note = coalesce($4, review_note), updated_at = now(),
              reviewer_id = case when $3 in ('approved', 'rejected') then $2 else reviewer_id end
       where id = $1 and status = any($5) returning *`,
      [id, adminId, to, note ?? null, from],
    );
    if (!rows[0]) {
      await this.get(id); // 404 if missing
      throw new ConflictException(`A draft that is ${(await this.get(id)).status} cannot do that`);
    }
    await this.audit.log({ actorId: adminId, action, entity: 'lesson_draft', entityId: id, ip });
    return mapRow(rows[0]);
  }

  submit(adminId: string, id: string, ip?: string) {
    return this.move(adminId, id, ['draft', 'rejected'], 'in_review', 'studio.submit', ip);
  }

  reject(adminId: string, id: string, note: string, ip?: string) {
    return this.move(adminId, id, ['in_review'], 'rejected', 'studio.reject', ip, note);
  }

  /** Publishing needs a human who has reviewed the draft. Re-validates, so nothing invalid can reach a learner. */
  async approve(adminId: string, id: string, ip?: string) {
    const draft = await this.get(id);
    if (draft.status !== 'in_review') throw new ConflictException('Only a draft in review can be approved');
    const lesson = lessonSchema.parse(draft.content);
    if (this.content.isBuiltIn(lesson.id)) throw new ConflictException('That lesson id belongs to a built-in lesson');
    await this.db.tx(async (q) => {
      await q.query(
        `insert into published_lessons (id, draft_id, content, published_by) values ($1, $2, $3, $4)
         on conflict (id) do update set draft_id = $2, content = $3, published_by = $4, published_at = now()`,
        [lesson.id, id, JSON.stringify(lesson), adminId],
      );
      await q.query(`insert into published_lesson_versions (lesson_id, draft_id, content, published_by, note) values ($1, $2, $3, $4, 'Published')`, [lesson.id, id, JSON.stringify(lesson), adminId]);
      await q.query(`update lesson_drafts set status = 'approved', reviewer_id = $2, updated_at = now() where id = $1`, [id, adminId]);
      await this.audit.log({ actorId: adminId, action: 'studio.approve', entity: 'lesson_draft', entityId: id, ip, meta: { lessonId: lesson.id } }, q);
    });
    await this.content.reload();
    return this.get(id);
  }

  // ---------- lesson history and rollback ----------

  /** Published (non built-in) lessons, with how many versions each has. */
  async publishedLessons() {
    return (await this.db.query(
      `select p.id, p.content->>'title' as title, p.content->>'track' as track, p.published_at as "publishedAt",
              (select count(*)::int from published_lesson_versions v where v.lesson_id = p.id) as versions
         from published_lessons p order by p.published_at desc limit 300`)).rows;
  }

  async lessonVersions(lessonId: string) {
    const cur = (await this.db.query('select 1 from published_lessons where id = $1', [lessonId])).rows[0];
    if (!cur) throw new NotFoundException('That lesson is not published');
    const rows = (await this.db.query(
      `select v.id, v.published_at as "publishedAt", v.note, v.content->>'title' as title, u.display_name as "publishedBy",
              (v.content = (select content from published_lessons where id = $1)) as "isCurrent"
         from published_lesson_versions v left join users u on u.id = v.published_by where v.lesson_id = $1 order by v.id desc limit 50`, [lessonId])).rows;
    return rows;
  }

  /** Puts an earlier version back in front of learners. The current version stays in the history, so a rollback can be undone. */
  async rollback(adminId: string, lessonId: string, versionId: number, reason: string, ip?: string) {
    const v = (await this.db.query<{ id: number; draft_id: string | null; content: unknown }>('select id, draft_id, content from published_lesson_versions where id = $1 and lesson_id = $2', [versionId, lessonId])).rows[0];
    if (!v) throw new NotFoundException('That version was not found for this lesson');
    const lesson = lessonSchema.parse(v.content); // an old version must still pass today's content rules
    if (this.content.isBuiltIn(lesson.id)) throw new ConflictException('That lesson id belongs to a built-in lesson');
    await this.db.tx(async (q) => {
      const cur = (await q.query<{ same: boolean }>('select (content = $2::jsonb) as same from published_lessons where id = $1 for update', [lessonId, JSON.stringify(lesson)])).rows[0];
      if (!cur) throw new NotFoundException('That lesson is not published');
      if (cur.same) throw new ConflictException('That version is already the live one');
      await q.query('update published_lessons set draft_id = coalesce($2, draft_id), content = $3, published_by = $4, published_at = now() where id = $1', [lessonId, v.draft_id, JSON.stringify(lesson), adminId]);
      await q.query(`insert into published_lesson_versions (lesson_id, draft_id, content, published_by, note) values ($1, $2, $3, $4, $5)`, [lessonId, v.draft_id, JSON.stringify(lesson), adminId, `Rolled back to version ${v.id}: ${reason}`.slice(0, 300)]);
      await this.audit.log({ actorId: adminId, action: 'studio.rollback', entity: 'published_lesson', ip, meta: { lessonId, toVersion: v.id, reason } }, q);
    });
    await this.content.reload();
    return this.lessonVersions(lessonId);
  }
}
