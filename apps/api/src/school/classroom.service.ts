import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AssistantsService } from '../assistants/assistants.service';
import { AuditService } from '../audit/audit.service';
import { ContentService } from '../content/content.service';
import { DatabaseService } from '../db/database.service';
import { NotifyService } from '../notify/notify.service';
import { ProgressService } from './progress.service';

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/** Homework, announcements, class insights, term reports and the school-wide view. Only ever about children in a class their parent chose to join. */
@Injectable()
export class ClassroomService {
  constructor(private readonly db: DatabaseService, private readonly content: ContentService, private readonly notify: NotifyService, private readonly progress: ProgressService, private readonly audit: AuditService, private readonly ai: AssistantsService) {}

  private async own(teacherId: string, classId: string) {
    const { rows } = await this.db.query<{ id: string; name: string; school: string }>(`select c.id, c.name, s.name as school from classes c join schools s on s.id = c.school_id where c.id = $1 and c.teacher_id = $2`, [classId, teacherId]);
    if (!rows[0]) throw new NotFoundException('Class not found');
    return rows[0];
  }
  private async members(classId: string) {
    return (await this.db.query<{ id: string; name: string }>(`select u.id, u.display_name as name from class_students cs join users u on u.id = cs.student_id where cs.class_id = $1 and u.status = 'active' order by u.display_name`, [classId])).rows;
  }

  // ---------------- homework ----------------
  async assign(teacherId: string, classId: string, d: { lessonId: string; dueOn?: string; note?: string }) {
    const cls = await this.own(teacherId, classId);
    const lesson = (await this.content.catalog()).lessons.find((l) => l.id === d.lessonId);
    if (!lesson) throw new BadRequestException('That lesson does not exist');
    if (d.dueOn && d.dueOn < new Date().toISOString().slice(0, 10)) throw new BadRequestException('The due date is in the past');
    const { rows } = await this.db.query<{ id: string }>(`insert into assignments (class_id, teacher_id, lesson_id, title, note, due_on) values ($1,$2,$3,$4,$5,$6) returning id`, [classId, teacherId, d.lessonId, lesson.title, d.note ?? null, d.dueOn ?? null]);
    const id = rows[0].id;
    // Parents hear about it in the app. Children's accounts have no contact details.
    const parents = (await this.db.query<{ parent_id: string; name: string }>(`select distinct ps.parent_id, u.display_name as name from class_students cs join parent_students ps on ps.student_id = cs.student_id join users u on u.id = cs.student_id where cs.class_id = $1`, [classId])).rows;
    for (const p of parents) await this.notify.deliver(p.parent_id, { kind: 'assignment', title: `New homework in ${cls.name}`, body: `${lesson.title}${d.dueOn ? `, due ${d.dueOn}` : ''}`, dedupe: `assign:${id}`, url: '/parent' }, { push: false });
    await this.audit.log({ actorId: teacherId, action: 'class.assign', entity: 'assignment', entityId: id, meta: { lessonId: d.lessonId } });
    return { id };
  }

  async assignments(teacherId: string, classId: string) {
    await this.own(teacherId, classId);
    const members = await this.members(classId);
    const rows = (await this.db.query<any>(`select id, lesson_id as "lessonId", title, note, due_on::text as "dueOn", archived, created_at as "createdAt" from assignments where class_id = $1 order by created_at desc limit 50`, [classId])).rows;
    const done = (await this.db.query<{ student_id: string; lesson_id: string }>(`select student_id, lesson_id from lesson_progress where student_id = any($1::uuid[]) and completed and not deleted`, [members.map((m) => m.id)])).rows;
    const today = new Date().toISOString().slice(0, 10);
    return {
      students: members.length,
      assignments: rows.map((a) => {
        const finished = new Set(done.filter((d) => d.lesson_id === a.lessonId).map((d) => d.student_id));
        return { ...a, done: members.filter((m) => finished.has(m.id)).length, total: members.length, overdue: !!a.dueOn && a.dueOn < today && finished.size < members.length, waiting: members.filter((m) => !finished.has(m.id)).map((m) => firstName(m.name)) };
      }),
    };
  }
  async archiveAssignment(teacherId: string, id: string) {
    const r = await this.db.query(`update assignments a set archived = true from classes c where a.id = $1 and c.id = a.class_id and c.teacher_id = $2`, [id, teacherId]);
    if (!r.rowCount) throw new NotFoundException();
    return { id, archived: true };
  }

  // ---------------- announcements ----------------
  async post(teacherId: string, classId: string, body: string) {
    const cls = await this.own(teacherId, classId);
    const { rows } = await this.db.query<{ id: string }>(`insert into class_posts (class_id, teacher_id, body) values ($1,$2,$3) returning id`, [classId, teacherId, body]);
    const parents = (await this.db.query<{ parent_id: string }>(`select distinct ps.parent_id from class_students cs join parent_students ps on ps.student_id = cs.student_id where cs.class_id = $1`, [classId])).rows;
    for (const p of parents) await this.notify.deliver(p.parent_id, { kind: 'classpost', title: `Message from ${cls.name}`, body: body.slice(0, 120), dedupe: `post:${rows[0].id}`, url: '/parent' }, { push: false });
    return { id: rows[0].id };
  }
  async posts(teacherId: string, classId: string) {
    await this.own(teacherId, classId);
    return { posts: (await this.db.query(`select id, body, created_at as "createdAt" from class_posts where class_id = $1 order by created_at desc limit 30`, [classId])).rows };
  }

  /** What a learner (or a parent, for each child) sees: homework with done marks, and class messages. */
  async mine(userId: string, role: string) {
    const kids = role === 'parent' ? (await this.db.query<{ id: string; name: string }>(`select u.id, u.display_name as name from parent_students ps join users u on u.id = ps.student_id where ps.parent_id = $1`, [userId])).rows : [{ id: userId, name: '' }];
    const out: any[] = [];
    for (const k of kids) {
      const homework = (await this.db.query<any>(
        `select a.id, a.lesson_id as "lessonId", a.title, a.note, a.due_on::text as "dueOn", c.name as "className", u.display_name as teacher,
                exists (select 1 from lesson_progress p where p.student_id = $1 and p.lesson_id = a.lesson_id and p.completed and not p.deleted) as done
           from assignments a join classes c on c.id = a.class_id join class_students cs on cs.class_id = a.class_id and cs.student_id = $1 join users u on u.id = a.teacher_id
          where not a.archived and not c.archived order by done, a.due_on nulls last, a.created_at desc limit 20`, [k.id])).rows;
      const posts = (await this.db.query<any>(`select p.id, p.body, p.created_at as "createdAt", c.name as "className" from class_posts p join classes c on c.id = p.class_id join class_students cs on cs.class_id = p.class_id and cs.student_id = $1 order by p.created_at desc limit 5`, [k.id])).rows;
      out.push({ studentId: k.id, name: k.name, homework, posts });
    }
    return { children: out };
  }

  // ---------------- insights ----------------
  async insights(teacherId: string, classId: string) {
    await this.own(teacherId, classId);
    const members = await this.members(classId);
    const ids = members.map((m) => m.id);
    const sums = await this.progress.summaries(ids);
    const week = Date.now() - 7 * 86_400_000;
    const active = ids.filter((i) => { const l = sums.get(i)?.lastActive; return l && new Date(l).getTime() > week; }).length;
    const lessons = (await this.content.catalog()).lessons;
    const prog = (await this.db.query<{ lesson_id: string; started: number; completed: number }>(`select lesson_id, count(*)::int as started, count(*) filter (where completed)::int as completed from lesson_progress where student_id = any($1::uuid[]) and not deleted and furthest_step > 0 group by 1`, [ids])).rows;
    const stuck = prog.filter((p) => p.started - p.completed >= Math.max(2, Math.ceil(ids.length * 0.3))).map((p) => ({ lessonId: p.lesson_id, title: lessons.find((l) => l.id === p.lesson_id)?.title ?? p.lesson_id, stuck: p.started - p.completed })).sort((a, b) => b.stuck - a.stuck).slice(0, 3);
    const pending = (await this.db.query<{ n: number }>(`select count(*)::int n from assignments where class_id = $1 and not archived`, [classId])).rows[0].n;
    const quiet = members.filter((m) => { const l = sums.get(m.id)?.lastActive; return !l || new Date(l).getTime() < week; }).map((m) => firstName(m.name));
    const tips: string[] = [];
    if (ids.length && active / ids.length < 0.5) tips.push('Fewer than half the class were active this week. A short homework with a due date often brings them back.');
    for (const s of stuck) tips.push(`${s.stuck} learners started "${s.title}" but did not finish. Consider going through it together.`);
    if (quiet.length && quiet.length <= 5) tips.push(`Check in with ${quiet.join(', ')}: no activity for a week.`);
    if (!pending && ids.length) tips.push('No homework is set. One lesson a week keeps the habit going.');
    return { students: ids.length, activeThisWeek: active, quiet, stuckLessons: stuck, tips };
  }

  // ---------------- term report ----------------
  private async reportData(teacherId: string, classId: string, studentId: string) {
    const cls = await this.own(teacherId, classId);
    const m = (await this.members(classId)).find((x) => x.id === studentId);
    if (!m) throw new NotFoundException('Learner not in this class');
    const s = (await this.progress.summaries([studentId])).get(studentId)!;
    const cat = (await this.content.catalog()).lessons;
    const done = (await this.db.query<{ lesson_id: string }>(`select lesson_id from lesson_progress where student_id = $1 and completed and not deleted order by updated_at`, [studentId])).rows.map((r) => cat.find((l) => l.id === r.lesson_id)?.title ?? r.lesson_id);
    const hw = (await this.db.query<{ total: number; done: number }>(`select count(*)::int total, count(*) filter (where exists (select 1 from lesson_progress p where p.student_id = $2 and p.lesson_id = a.lesson_id and p.completed and not p.deleted))::int done from assignments a where a.class_id = $1`, [classId, studentId])).rows[0];
    const teacher = (await this.db.query<{ n: string }>(`select display_name n from users where id = $1`, [teacherId])).rows[0].n;
    return { cls, name: m.name, s, done, hw, teacher };
  }
  async report(teacherId: string, classId: string, studentId: string, term: string) {
    const d = await this.reportData(teacherId, classId, studentId);
    const c = (await this.db.query<{ body: string }>(`select body from report_comments where class_id = $1 and student_id = $2 and term = $3`, [classId, studentId, term])).rows[0];
    await this.audit.log({ actorId: teacherId, action: 'class.report_viewed', entity: 'class', entityId: classId, meta: { term } });
    return { school: d.cls.school, className: d.cls.name, term, student: d.name, teacher: d.teacher, generatedOn: new Date().toISOString().slice(0, 10),
      lessonsCompleted: d.s.lessonsCompleted, totalLessons: d.s.totalLessons, quizAverage: d.s.quizAverage, quizAttempts: d.s.quizAttempts, projects: d.s.projects, lastActive: d.s.lastActive,
      homework: d.hw, lessonTitles: d.done.slice(-12), comment: c?.body ?? '' };
  }
  async saveComment(teacherId: string, classId: string, studentId: string, term: string, body: string) {
    await this.reportData(teacherId, classId, studentId);
    await this.db.query(`insert into report_comments (class_id, student_id, term, body) values ($1,$2,$3,$4) on conflict (class_id, student_id, term) do update set body = excluded.body, updated_at = now()`, [classId, studentId, term, body]);
    return { saved: true };
  }
  /** A starting point for the teacher's words. It sees the first name and the numbers only, and the teacher edits it. */
  async suggestComment(teacherId: string, classId: string, studentId: string) {
    const d = await this.reportData(teacherId, classId, studentId);
    const text = await this.ai.suggest('report_comment', `First name: ${firstName(d.name)}\nLessons completed: ${d.s.lessonsCompleted} of ${d.s.totalLessons}\nQuiz average: ${d.s.quizAverage ?? 'no quizzes yet'}\nProjects built: ${d.s.projects}\nHomework done: ${d.hw.done} of ${d.hw.total}`);
    return { text, note: 'A draft for you to edit. Nothing is saved or sent until you save it.' };
  }

  // ---------------- whole school ----------------
  async schoolInsights(adminId: string, schoolId: string) {
    if (!(await this.db.query(`select 1 from school_members where school_id = $1 and user_id = $2 and role = 'admin'`, [schoolId, adminId])).rowCount) throw new NotFoundException('School not found');
    const classes = (await this.db.query<any>(`select c.id, c.name, u.display_name as teacher, c.archived,
        (select count(*)::int from class_students cs join users s on s.id = cs.student_id where cs.class_id = c.id and s.status = 'active') as students,
        (select count(*)::int from class_students cs where cs.class_id = c.id and exists (select 1 from lesson_progress p where p.student_id = cs.student_id and p.updated_at > now() - interval '7 days')) as active,
        (select count(*)::int from assignments a where a.class_id = c.id and not a.archived) as homework,
        (select count(*)::int from assignments a where a.class_id = c.id and a.created_at > now() - interval '30 days') as "setLast30"
      from classes c join users u on u.id = c.teacher_id where c.school_id = $1 order by c.name`, [schoolId])).rows;
    return { classes: classes.map((c: any) => ({ ...c, activePercent: c.students ? Math.round((c.active / c.students) * 100) : 0 })), totals: { classes: classes.length, learners: classes.reduce((a: number, c: any) => a + c.students, 0), activeThisWeek: classes.reduce((a: number, c: any) => a + c.active, 0) } };
  }
}
