import { BadRequestException, ForbiddenException, Injectable, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../db/database.service';
import { ContentService } from '../content/content.service';
import { person } from '../grow/common';
import { toolByKey } from '../connect/environments';

export const DEFAULT_COURSE = 'web-start';
export type Lock = null | 'finish_previous' | 'one_at_a_time' | 'payment_required' | 'coming_soon';

interface CourseRow { id: string; title: string; summary: string; position: number; audience: string; free: boolean; weeks: number; active: boolean; kind: string; tool_key: string | null }

/**
 * The learning path, enforced on the server.
 * Children follow one fixed order and cannot skip ahead. Adults choose their own order but may only work on one course at a time.
 * The first course is free. Every later course needs an active subscription (a parent's for a child, their own for an adult).
 */
@Injectable()
export class PathService implements OnModuleInit {
  constructor(private readonly db: DatabaseService, private readonly content: ContentService) {}

  onModuleInit() { this.content.gate = this; }

  private async entitled(userId: string, adult: boolean): Promise<boolean> {
    const r = adult
      ? await this.db.query(`select 1 from subscriptions where parent_id = $1 and current_period_end > now() limit 1`, [userId])
      : await this.db.query(`select 1 from subscriptions s join parent_students ps on ps.parent_id = s.parent_id where ps.student_id = $1 and s.current_period_end > now() limit 1`, [userId]);
    return !!r.rowCount;
  }

  private courseOf(lesson: { course?: string }) { return lesson.course ?? DEFAULT_COURSE; }

  /** The learner's whole path with each course's status. */
  async view(userId: string) {
    const p = await person(this.db, userId);
    const adult = p.band === 'adult';
    const cat = await this.content.catalog();
    const done = new Set((await this.db.query<{ lesson_id: string }>(`select lesson_id from lesson_progress where student_id = $1 and completed and not deleted`, [userId])).rows.map((r) => r.lesson_id));
    const courses = (await this.db.query<CourseRow>(`select * from courses where active and kind = 'path' and audience in ($1, 'all') order by position, id`, [adult ? 'adult' : 'kids'])).rows;
    const toolRows = (await this.db.query<CourseRow>(`select * from courses where active and kind = 'tool' order by position, id`)).rows;
    const lessonsBy = new Map<string, typeof cat.lessons>();
    for (const l of cat.lessons) lessonsBy.set(this.courseOf(l), [...(lessonsBy.get(this.courseOf(l)) ?? []), l]);

    let order = courses.filter((c) => (lessonsBy.get(c.id)?.length ?? 0) > 0);
    if (adult) {
      const plan = (await this.db.query<{ course_ids: string[] }>(`select course_ids from learning_plans where user_id = $1`, [userId])).rows[0]?.course_ids ?? [];
      const rank = (id: string) => { const i = plan.indexOf(id); return i < 0 ? 1e6 : i; };
      order = [...order].sort((a, b) => rank(a.id) - rank(b.id) || a.position - b.position);
    }
    const isDone = (c: CourseRow) => (lessonsBy.get(c.id) ?? []).every((l) => done.has(l.id));
    // Finished courses go first, so "current" is always the first unfinished one.
    order = [...order.filter(isDone), ...order.filter((c) => !isDone(c))];
    const entitled = await this.entitled(userId, adult);
    let currentSeen = false;
    const out = order.map((c) => {
      const lessons = (lessonsBy.get(c.id) ?? []).map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, done: done.has(l.id) }));
      const complete = lessons.every((l) => l.done);
      let status: 'complete' | 'current' | 'locked' = 'locked';
      let lock: Lock = adult ? 'one_at_a_time' : 'finish_previous';
      if (complete) { status = 'complete'; lock = null; }
      else if (!currentSeen) {
        currentSeen = true; status = 'current'; lock = c.free || entitled ? null : 'payment_required';
      }
      return { id: c.id, title: c.title, summary: c.summary, weeks: c.weeks, free: c.free, status, lock, lessons, progress: { done: lessons.filter((l) => l.done).length, total: lessons.length } };
    });
    const soon = courses.filter((c) => !lessonsBy.get(c.id)?.length).map((c) => ({ id: c.id, title: c.title, summary: c.summary, weeks: c.weeks, free: c.free, status: 'locked' as const, lock: 'coming_soon' as Lock, lessons: [], progress: { done: 0, total: 0 } }));
    // The Tool studio shelf: in-depth courses on one outside tool each. They open at any time (no order), but only for ages the tool allows,
    // and, like every course after the free one, need a subscription unless the course is marked free.
    const tools = toolRows.flatMap((c) => {
      const tool = c.tool_key ? toolByKey(c.tool_key) : undefined;
      if (!tool || !tool.bands.includes(p.band as any)) return [];
      const lessons = (lessonsBy.get(c.id) ?? []).map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, done: done.has(l.id) }));
      const complete = lessons.length > 0 && lessons.every((l) => l.done);
      const lock: Lock = !lessons.length ? 'coming_soon' : complete || c.free || entitled ? null : 'payment_required';
      return [{ id: c.id, toolKey: tool.key, toolName: tool.name, title: c.title, summary: c.summary, weeks: c.weeks, free: c.free, status: complete ? 'complete' as const : 'open' as const, lock, lessons, progress: { done: lessons.filter((l) => l.done).length, total: lessons.length } }];
    });
    return { mode: adult ? 'chosen' : 'fixed', canChoose: adult, entitled, courses: [...out, ...soon], tools };
  }

  /** Adults only: choose the order courses will be studied in. Finished courses keep their place at the front. */
  async setPlan(userId: string, courseIds: string[]) {
    const p = await person(this.db, userId);
    if (p.band !== 'adult') throw new ForbiddenException('Children follow the curriculum order');
    const known = new Set((await this.db.query<{ id: string }>(`select id from courses where active and kind = 'path' and audience in ('adult', 'all')`)).rows.map((r) => r.id));
    if (new Set(courseIds).size !== courseIds.length || courseIds.some((id) => !known.has(id))) throw new BadRequestException('Unknown or repeated course');
    await this.db.query(`insert into learning_plans (user_id, course_ids) values ($1, $2) on conflict (user_id) do update set course_ids = $2, updated_at = now()`, [userId, courseIds]);
    return this.view(userId);
  }

  /** Is this learner allowed to open this lesson right now? Anyone who is not a learner (parent, teacher, staff) may preview. */
  async check(userId: string, lesson: { id: string; course?: string }): Promise<{ ok: true } | { ok: false; code: Lock & string; message: string }> {
    const p = await person(this.db, userId);
    if (p.role !== 'student') return { ok: true };
    const v = await this.view(userId);
    const tc = v.tools.find((x) => x.id === this.courseOf(lesson));
    if (tc) return tc.lock ? { ok: false, code: tc.lock as Lock & string, message: tc.lock === 'payment_required' ? 'Tool studio courses need a subscription. Ask a parent to subscribe, or subscribe, to open this one.' : 'This course is not open yet.' } : { ok: true };
    const c = v.courses.find((x) => x.id === this.courseOf(lesson));
    if (!c) return { ok: true }; // belongs to a course that is switched off or not for this age: handled by its own audience
    if (c.status === 'complete' || (c.status === 'current' && !c.lock)) return { ok: true };
    const msg: Record<string, string> = {
      payment_required: 'Your free course is finished or free access ends here. Ask a parent to subscribe, or subscribe, to keep going.',
      finish_previous: 'Finish your current course first. Each course unlocks when the one before it is done.',
      one_at_a_time: 'Finish the course you are on first. You can study one course at a time.',
      coming_soon: 'This course is not open yet.',
    };
    return { ok: false, code: c.lock as Lock & string, message: msg[c.lock as string] };
  }

  /** Used by the content catalog to flag each lesson as open or locked for this learner. */
  async lockMap(userId: string): Promise<Map<string, Lock>> {
    const p = await person(this.db, userId);
    const m = new Map<string, Lock>();
    if (p.role !== 'student') return m;
    const v = await this.view(userId);
    for (const c of v.courses) for (const l of c.lessons) m.set(l.id, c.status === 'complete' ? null : c.lock);
    for (const c of v.tools) for (const l of c.lessons) m.set(l.id, c.lock);
    return m;
  }

  async upsertCourse(id: string, d: { title: string; summary: string; position: number; audience: string; free: boolean; weeks: number; active: boolean; kind?: string; toolKey?: string | null }) {
    if (!/^[a-z0-9-]+$/.test(id)) throw new BadRequestException('Course id: lowercase letters, digits and dashes');
    await this.db.query(
      `insert into courses (id, title, summary, position, audience, free, weeks, active, kind, tool_key) values ($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9,'path'),case when $9 = 'tool' then $10 end)
       on conflict (id) do update set title=$2, summary=$3, position=$4, audience=$5, free=$6, weeks=$7, active=$8,
         kind=coalesce($9, courses.kind), tool_key=case when coalesce($9, courses.kind) = 'tool' then coalesce($10, courses.tool_key) end`,
      [id, d.title, d.summary, d.position, d.audience, d.free, d.weeks, d.active, d.kind ?? null, d.toolKey ?? null]);
    return { ok: true };
  }
  async courses() { return { courses: (await this.db.query(`select * from courses order by position, id`)).rows }; }
}
