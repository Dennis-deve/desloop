import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { ContentService } from '../content/content.service';
import { DatabaseService } from '../db/database.service';
import { ClassroomService } from './classroom.service';

export const planSchema = z.object({
  course: z.string().trim().min(1).max(80),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  perWeek: z.number().int().min(1).max(5),
}).strict();

const DAY = 86_400_000;
const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);
const BEHIND_BELOW = 0.7;

/** Spreads a course across the term, a few lessons a week, and shows whether the class is keeping up. Teachers can set a week's lessons as homework in one tap. */
@Injectable()
export class PacingService {
  constructor(private readonly db: DatabaseService, private readonly content: ContentService, private readonly classroom: ClassroomService, private readonly audit: AuditService) {}

  private async own(teacherId: string, classId: string) {
    const { rows } = await this.db.query<{ id: string }>('select id from classes where id = $1 and teacher_id = $2 and not archived', [classId, teacherId]);
    if (!rows[0]) throw new NotFoundException('Class not found');
  }

  private async courseLessons(course: string) {
    return (await this.content.catalog()).lessons.filter((l) => l.course === course).sort((a, b) => a.order - b.order);
  }

  async courses() {
    const by = new Map<string, number>();
    for (const l of (await this.content.catalog()).lessons) by.set(l.course, (by.get(l.course) ?? 0) + 1);
    return [...by].map(([course, lessons]) => ({ course, lessons })).sort((a, b) => a.course.localeCompare(b.course));
  }

  async save(teacherId: string, classId: string, d: z.infer<typeof planSchema>, ip?: string) {
    await this.own(teacherId, classId);
    const lessons = await this.courseLessons(d.course);
    if (!lessons.length) throw new BadRequestException('That course has no lessons');
    await this.db.query(
      `insert into class_pacing_plans (class_id, course, start_date, per_week, lesson_ids, created_by) values ($1,$2,$3,$4,$5,$6)
       on conflict (class_id) do update set course = excluded.course, start_date = excluded.start_date, per_week = excluded.per_week, lesson_ids = excluded.lesson_ids, updated_at = now()`,
      [classId, d.course, d.startDate, d.perWeek, lessons.map((l) => l.id), teacherId]);
    await this.audit.log({ actorId: teacherId, action: 'class.pacing_set', entity: 'class', entityId: classId, ip, meta: { course: d.course, perWeek: d.perWeek } });
    return this.plan(teacherId, classId);
  }

  async remove(teacherId: string, classId: string, ip?: string) {
    await this.own(teacherId, classId);
    await this.db.query('delete from class_pacing_plans where class_id = $1', [classId]);
    await this.audit.log({ actorId: teacherId, action: 'class.pacing_removed', entity: 'class', entityId: classId, ip });
    return { removed: true };
  }

  /** The plan week by week, with how much of each week's work the class has finished. */
  async plan(teacherId: string, classId: string) {
    await this.own(teacherId, classId);
    const courses = await this.courses();
    const p = (await this.db.query<{ course: string; start: string; per_week: number; lesson_ids: string[] }>('select course, start_date::text as start, per_week, lesson_ids from class_pacing_plans where class_id = $1', [classId])).rows[0];
    if (!p) return { plan: null, courses };
    const catalog = new Map((await this.content.catalog()).lessons.map((l) => [l.id, l]));
    const members = (await this.db.query<{ id: string }>(`select u.id from class_students cs join users u on u.id = cs.student_id where cs.class_id = $1 and u.status = 'active'`, [classId])).rows.map((r) => r.id);
    const done = (await this.db.query<{ lesson_id: string; n: number }>(
      `select lesson_id, count(distinct student_id)::int n from lesson_progress where student_id = any($1::uuid[]) and lesson_id = any($2::text[]) and completed and not deleted group by lesson_id`, [members, p.lesson_ids])).rows;
    const doneBy = new Map(done.map((d) => [d.lesson_id, d.n]));
    const assigned = new Set((await this.db.query<{ lesson_id: string }>('select lesson_id from assignments where class_id = $1 and not archived', [classId])).rows.map((r) => r.lesson_id));
    const t = today(); const weeks = [];
    for (let i = 0; i * p.per_week < p.lesson_ids.length; i++) {
      const startsOn = addDays(p.start, i * 7); const endsOn = addDays(startsOn, 6);
      const ids = p.lesson_ids.slice(i * p.per_week, (i + 1) * p.per_week);
      const lessons = ids.map((id) => ({ id, title: catalog.get(id)?.title ?? id, minutes: catalog.get(id)?.minutes ?? null, assigned: assigned.has(id), finished: doneBy.get(id) ?? 0 }));
      const state = endsOn < t ? 'past' : startsOn > t ? 'upcoming' : 'current';
      const shown = lessons.reduce((n, l) => n + l.finished, 0); const possible = lessons.length * members.length;
      const rate = possible ? Math.round((shown / possible) * 100) : null;
      weeks.push({ week: i + 1, startsOn, endsOn, state, lessons, rate, behind: state === 'past' && rate !== null && rate < BEHIND_BELOW * 100 });
    }
    const current = weeks.find((w) => w.state === 'current')?.week ?? (weeks.every((w) => w.state === 'past') ? null : 0);
    const behind = weeks.filter((w) => w.behind).map((w) => w.week);
    return {
      plan: { course: p.course, startDate: p.start, perWeek: p.per_week, totalLessons: p.lesson_ids.length, totalWeeks: weeks.length, endsOn: weeks[weeks.length - 1]?.endsOn ?? p.start },
      students: members.length, currentWeek: current || null, notStarted: weeks[0]?.state === 'upcoming', finished: current === null, behind, weeks, courses,
      advice: behind.length ? `The class is behind in week${behind.length > 1 ? 's' : ''} ${behind.join(', ')}. Fewer than ${BEHIND_BELOW * 100}% of the work was finished. Go over those lessons together before moving on.` : null,
    };
  }

  /** Sets one week's lessons as homework, due at the end of that week (or today if the week is over). Lessons already set are skipped. */
  async assignWeek(teacherId: string, classId: string, week: number) {
    const view = await this.plan(teacherId, classId);
    const w = 'weeks' in view ? view.weeks?.find((x) => x.week === week) : undefined;
    if (!w) throw new NotFoundException('That week is not in the plan');
    const due = w.endsOn < today() ? today() : w.endsOn;
    const made: string[] = [];
    for (const l of w.lessons.filter((x) => !x.assigned)) { await this.classroom.assign(teacherId, classId, { lessonId: l.id, dueOn: due, note: `Week ${week} of the plan` }); made.push(l.id); }
    return { week, assigned: made.length, skipped: w.lessons.length - made.length, dueOn: due };
  }
}
