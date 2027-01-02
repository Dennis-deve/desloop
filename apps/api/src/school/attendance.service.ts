import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../db/database.service';
import { NotifyService } from '../notify/notify.service';

export const STATUSES = ['present', 'absent', 'late', 'excused'] as const;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const dayQuery = day.optional();
export const daysQuery = z.coerce.number().int().min(7).max(120).default(30);
export const markSchema = z.object({
  day,
  marks: z.array(z.object({ studentId: z.string().uuid(), status: z.enum(STATUSES), note: z.string().trim().max(200).optional() }).strict()).min(1).max(300),
}).strict();

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const MAX_BACK_DAYS = 60;

/** The daily register. Only the class teacher writes it. Parents who joined the class are told in the app when their child is marked absent. */
@Injectable()
export class AttendanceService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, private readonly notify: NotifyService) {}

  private async own(teacherId: string, classId: string) {
    const { rows } = await this.db.query<{ id: string; name: string }>('select id, name from classes where id = $1 and teacher_id = $2 and not archived', [classId, teacherId]);
    if (!rows[0]) throw new NotFoundException('Class not found');
    return rows[0];
  }

  /** The class list for one day with whatever is already marked. Defaults to today. */
  async register(teacherId: string, classId: string, d?: string) {
    await this.own(teacherId, classId);
    const date = d ?? today();
    const students = (await this.db.query<{ id: string; name: string; status: string | null; note: string | null }>(
      `select u.id, u.display_name as name, a.status, a.note
         from class_students cs join users u on u.id = cs.student_id
         left join attendance a on a.class_id = cs.class_id and a.student_id = u.id and a.day = $2
        where cs.class_id = $1 and u.status = 'active' order by u.display_name`, [classId, date])).rows;
    return { day: date, students, marked: students.filter((s) => s.status).length };
  }

  async mark(teacherId: string, classId: string, input: z.infer<typeof markSchema>, ip?: string) {
    const cls = await this.own(teacherId, classId);
    if (input.day > today()) throw new BadRequestException('You cannot mark a day that has not happened yet');
    if (input.day < daysAgo(MAX_BACK_DAYS)) throw new BadRequestException(`Registers can be changed for the last ${MAX_BACK_DAYS} days only`);
    const ids = [...new Set(input.marks.map((m) => m.studentId))];
    const inClass = (await this.db.query<{ student_id: string }>('select student_id from class_students where class_id = $1 and student_id = any($2::uuid[])', [classId, ids])).rows.length;
    if (inClass !== ids.length) throw new BadRequestException('Some pupils are not in this class');
    const before = new Map((await this.db.query<{ student_id: string; status: string }>('select student_id, status from attendance where class_id = $1 and day = $2', [classId, input.day])).rows.map((r) => [r.student_id, r.status]));
    await this.db.tx(async (c) => {
      for (const m of input.marks) {
        await c.query(
          `insert into attendance (class_id, student_id, day, status, note, marked_by) values ($1,$2,$3,$4,$5,$6)
           on conflict (class_id, student_id, day) do update set status = excluded.status, note = excluded.note, marked_by = excluded.marked_by, updated_at = now()`,
          [classId, m.studentId, input.day, m.status, m.note || null, teacherId]);
      }
      await this.audit.log({ actorId: teacherId, action: 'class.attendance', entity: 'class', entityId: classId, ip, meta: { day: input.day, count: input.marks.length } }, c);
    });
    // Tell the parents of pupils newly marked absent (once per pupil per day).
    const newlyAbsent = input.marks.filter((m) => m.status === 'absent' && before.get(m.studentId) !== 'absent');
    for (const m of newlyAbsent) {
      const parents = (await this.db.query<{ parent_id: string; name: string }>(
        `select ps.parent_id, u.display_name as name from parent_students ps join users u on u.id = ps.student_id where ps.student_id = $1`, [m.studentId])).rows;
      for (const p of parents) await this.notify.deliver(p.parent_id, { kind: 'attendance', title: `${p.name.split(/\s+/)[0]} was marked absent`, body: `${cls.name}, ${input.day}. If this is a mistake, please tell the teacher.`, dedupe: `absent:${classId}:${m.studentId}:${input.day}`, url: '/parent' }, { push: false }).catch(() => undefined);
    }
    return this.register(teacherId, classId, input.day);
  }

  /** Per pupil over the last N days: how often they came, and anyone absent several days running. */
  async summary(teacherId: string, classId: string, days: number) {
    await this.own(teacherId, classId);
    const from = daysAgo(days - 1);
    const rows = (await this.db.query<{ id: string; name: string; present: number; late: number; absent: number; excused: number }>(
      `select u.id, u.display_name as name,
              count(*) filter (where a.status = 'present')::int present, count(*) filter (where a.status = 'late')::int late,
              count(*) filter (where a.status = 'absent')::int absent, count(*) filter (where a.status = 'excused')::int excused
         from class_students cs join users u on u.id = cs.student_id
         left join attendance a on a.class_id = cs.class_id and a.student_id = u.id and a.day >= $2
        where cs.class_id = $1 and u.status = 'active' group by u.id, u.display_name order by u.display_name`, [classId, from])).rows;
    const recent = (await this.db.query<{ student_id: string; day: string; status: string }>(
      `select student_id, day::text, status from attendance where class_id = $1 and day >= $2 order by day desc`, [classId, from])).rows;
    const streak = new Map<string, number>(); const done = new Set<string>();
    for (const r of recent) {
      if (done.has(r.student_id)) continue;
      if (r.status === 'absent') streak.set(r.student_id, (streak.get(r.student_id) ?? 0) + 1); else done.add(r.student_id);
    }
    const daysMarked = (await this.db.query<{ n: number }>('select count(distinct day)::int n from attendance where class_id = $1 and day >= $2', [classId, from])).rows[0].n;
    return {
      days, daysMarked,
      pupils: rows.map((r) => {
        const marked = r.present + r.late + r.absent + r.excused;
        return { ...r, marked, rate: marked ? Math.round(((r.present + r.late) / marked) * 100) : null, absentInARow: streak.get(r.id) ?? 0 };
      }),
    };
  }
}
