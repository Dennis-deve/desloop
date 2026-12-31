import { AiLimitsService } from '../governance/ai-limits.service';
import { BadGatewayException, ConflictException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { TOOLS, toolsFor, Band } from '../connect/environments';
import { aiLessonSchema } from './studio.schemas';
import { StudioService } from './studio.service';
import { curriculumById } from './curriculum';

export interface PlanInput { courseId: string; title: string; goal?: string; band: '7-12' | '13-17' | 'adult' | 'all'; level: 'beginner' | 'improver' | 'builder'; weeks: number; extra?: string }
type Component = 'course_plan' | 'lesson' | 'read' | 'try' | 'quiz' | 'practical' | 'real_life';

const catalogue = (band: string) => (band === 'all' ? TOOLS : toolsFor(band as Band)).map((t) => ({ key: t.key, name: t.name, category: t.category, summary: t.summary, bands: t.bands, guide: t.guide ?? [] }));

@Injectable()
export class CourseBuilderService {
  private readonly log = new Logger(CourseBuilderService.name);
  /** Replaceable in tests. */
  fetcher: typeof fetch = (...a) => fetch(...a);
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, private readonly studio: StudioService, @Inject(APP_CONFIG) private readonly cfg: AppConfig, private readonly limits: AiLimitsService) {}

  /** The free Render plan puts the AI service to sleep. While it wakes, Render answers 502/503/504 (not our JSON) or drops the call, so wait and try again. */
  wakeWaitMs = 90_000;
  private async ai(path: string, body: unknown, timeoutMs: number) {
    if (!this.cfg.aiServiceUrl) throw new ServiceUnavailableException('The AI service is not configured');
    const call = () => this.fetcher(`${this.cfg.aiServiceUrl}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    const asleep = async (r: Response | null) => !r || ([502, 503, 504].includes(r.status) && !(await r.clone().json().catch(() => null))?.detail);
    let res: Response | null = null;
    try { res = await call(); } catch { res = null; }
    if (await asleep(res)) {
      const until = Date.now() + this.wakeWaitMs;
      while (Date.now() < until) {
        await new Promise((r) => setTimeout(r, Math.min(5000, this.wakeWaitMs)));
        try { const h = await this.fetcher(`${this.cfg.aiServiceUrl}/health`, { signal: AbortSignal.timeout(8000) }); if (h.ok) break; } catch { /* still starting */ }
      }
      try { res = await call(); } catch { res = null; }
      if (await asleep(res)) throw new ServiceUnavailableException('The AI service is not answering. On the free Render plan it may still be starting: wait a minute and try again, and check the desloop-ai service is running.');
    }
    if (!res) throw new ServiceUnavailableException('The AI service could not be reached');
    if (res.status === 503) throw new ServiceUnavailableException('No AI model is available right now. Check the model keys on the desloop-ai service (see /health), then try again.');
    if (res.status === 401 || res.status === 403) throw new BadGatewayException('The AI service refused the request. AI_SERVICE_KEY must be the same on the API and on desloop-ai.');
    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      let d: any = {}; try { d = JSON.parse(raw); } catch { /* not JSON */ }
      const detail = typeof d.detail === 'string' ? d.detail : d.detail ? JSON.stringify(d.detail) : raw.replace(/\s+/g, ' ').trim();
      throw new BadGatewayException(`The AI service answered ${res.status}${detail ? `: ${detail.slice(0, 300)}` : ''}. Check the desloop-ai logs for the error.`);
    }
    return res.json() as Promise<any>;
  }

  private async brief(plan: any, item?: any, earlier: string[] = []) {
    const b = plan.brief;
    return {
      course: plan.title, goal: b.goal ?? '', band: b.band, level: b.level, weeks: b.weeks, extra: plan.extra ?? '', tools: catalogue(b.band), earlier,
      ...(item ? { track: item.track, lesson_title: item.title, objective: item.objective, practical: item.practical, prefer_tools: item.tools } : {}),
    };
  }

  async create(adminId: string, d: PlanInput, ip?: string) {
    const exists = await this.db.query('select 1 from course_plans where course_id = $1', [d.courseId]);
    if (exists.rowCount) throw new ConflictException('There is already a plan for that course id');
    await this.limits.reserve(adminId, 'studio');
    const base = { course: d.title, goal: d.goal ?? '', band: d.band, level: d.level, weeks: d.weeks, extra: d.extra ?? '', tools: catalogue(d.band) };
    const { plan } = await this.ai('/studio/plan', base, 120_000);
    const id = await this.db.tx(async (q) => {
      const p = await q.query(`insert into course_plans (author_id, course_id, title, summary, brief, extra) values ($1,$2,$3,$4,$5,$6) returning id`,
        [adminId, d.courseId, plan.title || d.title, plan.summary, JSON.stringify({ goal: d.goal ?? '', band: d.band, level: d.level, weeks: d.weeks }), d.extra ?? '']);
      let pos = 0;
      for (const [pi, part] of plan.parts.entries()) for (const l of part.lessons) {
        await q.query(`insert into course_plan_items (plan_id, position, part_index, part_name, title, track, objective, practical, tools) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [p.rows[0].id, pos++, pi, part.name, l.title, l.track, l.objective, !!l.practical, l.tools ?? []]);
      }
      // The course row is created switched off, so nothing shows until the owner approves lessons and turns it on.
      // A course from the curriculum keeps its place in the path and its free flag; others go to the end.
      const cur = curriculumById(d.courseId);
      await q.query(`insert into courses (id, title, summary, position, audience, free, weeks, active, kind, tool_key)
               values ($1,$2,$3,coalesce($6::int,(select coalesce(max(position),0)+1 from courses)),$4,$7,$5,false,$8,$9) on conflict (id) do nothing`,
        [d.courseId, plan.title || d.title, plan.summary, cur?.path === 'both' ? 'all' : d.band === 'adult' ? 'adult' : d.band === 'all' ? 'all' : 'kids', d.weeks, cur?.position ?? null, cur?.free ?? false, cur?.kind === 'tool' ? 'tool' : 'path', cur?.toolKey ?? null]);
      return p.rows[0].id as string;
    });
    await this.audit.log({ actorId: adminId, action: 'studio.course_plan', entity: 'course_plan', entityId: id, ip, meta: { courseId: d.courseId } });
    return this.get(id);
  }

  async list() {
    const r = await this.db.query(`select p.id, p.course_id, p.title, p.updated_at, p.running,
      (select count(*) from course_plan_items i where i.plan_id = p.id) total,
      (select count(*) from course_plan_items i where i.plan_id = p.id and i.status = 'drafted') drafted
      from course_plans p order by p.updated_at desc limit 100`);
    return r.rows.map((x: any) => ({ id: x.id, courseId: x.course_id, title: x.title, running: x.running, total: Number(x.total), drafted: Number(x.drafted), updatedAt: x.updated_at }));
  }

  async get(id: string) {
    const p = (await this.db.query('select * from course_plans where id = $1', [id])).rows[0];
    if (!p) throw new NotFoundException('Plan not found');
    const items = (await this.db.query('select * from course_plan_items where plan_id = $1 order by position', [id])).rows;
    return {
      id: p.id, courseId: p.course_id, title: p.title, summary: p.summary, brief: p.brief, extra: p.extra, running: p.running,
      items: items.map((i: any) => ({ id: i.id, position: i.position, part: i.part_index + 1, partName: i.part_name, title: i.title, track: i.track, objective: i.objective, practical: i.practical, tools: i.tools, status: i.status, draftId: i.draft_id, review: i.review, error: i.error })),
    };
  }

  async setExtra(id: string, extra: string) {
    const r = await this.db.query('update course_plans set extra = $2, updated_at = now() where id = $1', [id, extra]);
    if (!r.rowCount) throw new NotFoundException('Plan not found');
    return this.get(id);
  }

  /** What the model would be told. Calls no model. */
  async prompt(id: string, component: Component, itemId?: string) {
    const plan = await this.get(id);
    const item = itemId ? plan.items.find((i) => i.id === itemId) : undefined;
    if (itemId && !item) throw new NotFoundException('Lesson not found in this plan');
    return this.ai('/studio/prompt', { ...(await this.brief({ ...plan, brief: plan.brief }, item, plan.items.filter((i) => item && i.position < item.position).map((i) => i.title))), component }, 20_000);
  }

  async generateItem(adminId: string, planId: string, itemId: string, ip?: string) {
    const plan = await this.get(planId);
    const item = plan.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundException('Lesson not found in this plan');
    if (item.status === 'generating') throw new ConflictException('That lesson is being written already');
    await this.limits.reserve(adminId, 'studio');
    await this.db.query(`update course_plan_items set status = 'generating', error = null where id = $1`, [itemId]);
    try {
      const earlier = plan.items.filter((i) => i.position < item.position).map((i) => i.title);
      const out = await this.ai('/studio/lesson', await this.brief(plan, item, earlier), 240_000);
      const parsed = aiLessonSchema.safeParse(out.lesson);
      if (!parsed.success) throw new BadGatewayException('The AI lesson failed the content rules.');
      const row = await this.studio.addAiDraft(adminId, { ...parsed.data, track: item.track as any, course: plan.courseId }, ip);
      await this.db.query(`update course_plan_items set status = 'drafted', draft_id = $2, review = $3 where id = $1`, [itemId, row.id, JSON.stringify(out.review ?? null)]);
      await this.db.query('update course_plans set updated_at = now() where id = $1', [planId]);
      return this.get(planId);
    } catch (e) {
      await this.db.query(`update course_plan_items set status = 'failed', error = $2 where id = $1`, [itemId, String((e as Error).message).slice(0, 300)]);
      throw e;
    }
  }

  /** Writes every lesson that is not drafted yet, one after another, in the background. A failure is recorded and the rest carry on. */
  async generateAll(adminId: string, planId: string, ip?: string) {
    const claimed = await this.db.query('update course_plans set running = true where id = $1 and not running returning id', [planId]);
    if (!claimed.rowCount) { await this.get(planId); throw new ConflictException('This course is already being written'); }
    const todo = (await this.get(planId)).items.filter((i) => i.status === 'todo' || i.status === 'failed');
    void (async () => {
      try { for (const i of todo) { try { await this.generateItem(adminId, planId, i.id, ip); } catch (e) { this.log.warn(`lesson ${i.title} failed: ${(e as Error).message}`); } } }
      finally { await this.db.query('update course_plans set running = false where id = $1', [planId]).catch(() => undefined); }
    })();
    return { started: todo.length };
  }

  /** A restart can leave a plan marked as running. */
  async resetStuck() { await this.db.query(`update course_plans set running = false`); await this.db.query(`update course_plan_items set status = 'todo' where status = 'generating'`); }
}
