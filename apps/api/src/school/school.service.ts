import { SchoolApprovalService } from '../governance/school-approval.service';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { DatabaseService, Queryable } from '../db/database.service';
import { ProgressService } from './progress.service';

// No 0, 1, I or O so codes are easy to read out and copy by hand.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

@Injectable()
export class SchoolService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly progress: ProgressService,
  ) {}

  // ---------- schools ----------

  async createSchool(adminId: string, name: string, ip?: string) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ id: string }>(
        'insert into schools (name, created_by) values ($1, $2) returning id',
        [name, adminId],
      );
      await c.query(`insert into school_members (school_id, user_id, role) values ($1, $2, 'admin')`, [rows[0].id, adminId]);
      await this.audit.log({ actorId: adminId, action: 'school.created', entity: 'school', entityId: rows[0].id, ip }, c);
      return { id: rows[0].id, name, verified: false, status: 'pending' };
    });
  }

  async mySchools(userId: string) {
    const { rows } = await this.db.query(
      `select s.id, s.name, s.verified, s.status, s.seat_limit as "seatLimit", m.role from school_members m join schools s on s.id = m.school_id
       where m.user_id = $1 order by s.created_at`,
      [userId],
    );
    return rows;
  }

  private async requireMember(q: Queryable, schoolId: string, userId: string, role?: 'admin' | 'teacher') {
    const { rowCount } = await q.query(
      `select 1 from school_members where school_id = $1 and user_id = $2 ${role ? 'and role = $3' : ''}`,
      role ? [schoolId, userId, role] : [schoolId, userId],
    );
    // Same answer for "no such school" and "not yours".
    if (!rowCount) throw new NotFoundException();
  }

  async addTeacher(adminId: string, schoolId: string, email: string, ip?: string) {
    await this.db.tx(async (c) => {
      await this.requireMember(c, schoolId, adminId, 'admin');
      const { rows } = await c.query<{ id: string }>(`select id from users where email = $1 and role = 'teacher' and status = 'active'`, [email]);
      // The teacher must already have registered, and we do not reveal whether an email exists beyond this.
      if (!rows[0]) throw new NotFoundException('No teacher account with that email. Ask them to register first.');
      await c.query(
        `insert into school_members (school_id, user_id, role) values ($1, $2, 'teacher') on conflict do nothing`,
        [schoolId, rows[0].id],
      );
      await this.audit.log({ actorId: adminId, action: 'school.teacher_added', entity: 'school', entityId: schoolId, ip, meta: { teacherId: rows[0].id } }, c);
    });
    return { ok: true };
  }

  async overview(adminId: string, schoolId: string) {
    await this.requireMember(this.db, schoolId, adminId, 'admin');
    const { rows: classes } = await this.db.query(
      `select c.id, c.name, c.archived, u.display_name as "teacher", c.campus_id as "campusId", ca.name as "campus",
              (select count(*) from class_students cs where cs.class_id = c.id)::int as students
       from classes c join users u on u.id = c.teacher_id left join campuses ca on ca.id = c.campus_id where c.school_id = $1 order by c.created_at`,
      [schoolId],
    );
    const { rows: teachers } = await this.db.query(
      `select u.id, u.display_name as "displayName", u.email from school_members m join users u on u.id = m.user_id
       where m.school_id = $1 and m.role = 'teacher' order by u.display_name`,
      [schoolId],
    );
    const { rows: campuses } = await this.db.query(
      `select ca.id, ca.name, (select count(*)::int from classes c where c.campus_id = ca.id) as classes,
              (select count(*)::int from class_students cs join classes c on c.id = cs.class_id where c.campus_id = ca.id) as students
         from campuses ca where ca.school_id = $1 order by ca.name`, [schoolId]);
    return { classes, teachers, campuses }; // counts only: school admins do not see individual learners
  }

  // ---------- campuses ----------

  async addCampus(adminId: string, schoolId: string, name: string) {
    await this.requireMember(this.db, schoolId, adminId, 'admin');
    try {
      const { rows } = await this.db.query<{ id: string }>('insert into campuses (school_id, name) values ($1, $2) returning id', [schoolId, name]);
      await this.audit.log({ actorId: adminId, action: 'campus.created', entity: 'campus', entityId: rows[0].id });
      return { id: rows[0].id, name };
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ConflictException('This school already has a campus with that name');
      throw e;
    }
  }

  async setClassCampus(adminId: string, schoolId: string, classId: string, campusId: string | null) {
    await this.requireMember(this.db, schoolId, adminId, 'admin');
    if (campusId && !(await this.db.query('select 1 from campuses where id = $1 and school_id = $2', [campusId, schoolId])).rowCount) throw new NotFoundException('Campus not found');
    const r = await this.db.query('update classes set campus_id = $3 where id = $1 and school_id = $2', [classId, schoolId, campusId]);
    if (!r.rowCount) throw new NotFoundException('Class not found');
    return { classId, campusId };
  }

  // ---------- classes ----------

  async createClass(teacherId: string, schoolId: string, name: string, ip?: string) {
    await this.requireMember(this.db, schoolId, teacherId);
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const { rows } = await this.db.query<{ id: string; join_code: string }>(
          'insert into classes (school_id, teacher_id, name, join_code) values ($1, $2, $3, $4) returning id, join_code',
          [schoolId, teacherId, name, makeCode()],
        );
        await this.audit.log({ actorId: teacherId, action: 'class.created', entity: 'class', entityId: rows[0].id, ip });
        return { id: rows[0].id, name, joinCode: rows[0].join_code };
      } catch (err) {
        if ((err as { code?: string }).code !== '23505') throw err; // code collision: try another
      }
    }
    throw new ConflictException('Could not make a class code. Please try again.');
  }

  async myClasses(teacherId: string) {
    const { rows } = await this.db.query(
      `select c.id, c.name, c.join_code as "joinCode", c.archived, s.name as school,
              (select count(*) from class_students cs where cs.class_id = c.id)::int as students
       from classes c join schools s on s.id = c.school_id where c.teacher_id = $1 order by c.created_at`,
      [teacherId],
    );
    return rows;
  }

  private async ownClass(q: Queryable, teacherId: string, classId: string) {
    const { rows } = await q.query<{ id: string; name: string }>('select id, name from classes where id = $1 and teacher_id = $2', [classId, teacherId]);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  async classProgress(teacherId: string, classId: string, ip?: string) {
    const cls = await this.ownClass(this.db, teacherId, classId);
    const { rows } = await this.db.query<{ id: string; display_name: string; age_band: string }>(
      `select u.id, u.display_name, u.age_band from class_students cs join users u on u.id = cs.student_id
       where cs.class_id = $1 and u.status = 'active' order by u.display_name`,
      [classId],
    );
    const sums = await this.progress.summaries(rows.map((r) => r.id));
    // Looking at children's data is itself recorded.
    await this.audit.log({ actorId: teacherId, action: 'class.progress_viewed', entity: 'class', entityId: classId, ip, meta: { students: rows.length } });
    return {
      class: { id: cls.id, name: cls.name },
      students: rows.map((r) => {
        const s = sums.get(r.id)!;
        // Early warning: a learner who has gone quiet, or is struggling in quizzes. A prompt to check in, never a label.
        const reasons: string[] = [];
        const idleDays = s.lastActive ? (Date.now() - new Date(s.lastActive).getTime()) / 86_400_000 : null;
        if (idleDays === null) reasons.push('Has not started yet');
        else if (idleDays > 14) reasons.push(`No activity for ${Math.floor(idleDays)} days`);
        if (s.quizAverage !== null && s.quizAttempts >= 3 && s.quizAverage < 50) reasons.push(`Quiz average is ${s.quizAverage}%`);
        return { id: r.id, displayName: r.display_name, ageBand: r.age_band, ...s, studentId: undefined, atRisk: reasons.length > 0, riskReasons: reasons };
      }),
    };
  }

  async removeStudentFromClass(teacherId: string, classId: string, studentId: string, ip?: string) {
    await this.ownClass(this.db, teacherId, classId);
    const res = await this.db.query('delete from class_students where class_id = $1 and student_id = $2', [classId, studentId]);
    if (!res.rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: teacherId, action: 'class.student_removed', entity: 'class', entityId: classId, ip, meta: { studentId } });
  }

  async setArchived(teacherId: string, classId: string, archived: boolean) {
    await this.ownClass(this.db, teacherId, classId);
    await this.db.query('update classes set archived = $2 where id = $1', [classId, archived]);
  }

  // ---------- parent side ----------

  /** What a parent is shown before they agree to join. Throttled in the controller to stop code guessing. */
  async preview(code: string) {
    const { rows } = await this.db.query(
      `select c.name as "className", s.name as "schoolName", s.verified as "schoolVerified", u.display_name as "teacherName"
       from classes c join schools s on s.id = c.school_id join users u on u.id = c.teacher_id
       where c.join_code = $1 and not c.archived`,
      [code],
    );
    if (!rows[0]) throw new NotFoundException('That class code was not found');
    return rows[0];
  }

  private async requireOwnChild(q: Queryable, parentId: string, childId: string) {
    const { rowCount } = await q.query('select 1 from parent_students where parent_id = $1 and student_id = $2', [parentId, childId]);
    if (!rowCount) throw new NotFoundException();
  }

  async joinClass(parentId: string, childId: string, code: string, ip?: string) {
    return this.db.tx(async (c) => {
      await this.requireOwnChild(c, parentId, childId);
      const { rows } = await c.query<{ id: string; name: string }>('select id, name from classes where join_code = $1 and not archived', [code]);
      if (!rows[0]) throw new NotFoundException('That class code was not found');
      const sch = (await c.query<{ school_id: string; counted: boolean }>(
        `select c.school_id, exists (select 1 from class_students cs join classes k on k.id = cs.class_id where k.school_id = c.school_id and not k.archived and cs.student_id = $2) as counted from classes c where c.id = $1`, [rows[0].id, childId])).rows[0];
      if (sch) await SchoolApprovalService.assertCanEnrol(c, sch.school_id, sch.counted ? 0 : 1);
      await c.query('insert into class_students (class_id, student_id, consented_by) values ($1, $2, $3) on conflict do nothing', [rows[0].id, childId, parentId]);
      await this.audit.log({ actorId: parentId, action: 'class.consent_given', entity: 'class', entityId: rows[0].id, ip, meta: { studentId: childId } }, c);
      return { classId: rows[0].id, className: rows[0].name };
    });
  }

  async leaveClass(parentId: string, childId: string, classId: string, ip?: string) {
    await this.db.tx(async (c) => {
      await this.requireOwnChild(c, parentId, childId);
      const res = await c.query('delete from class_students where class_id = $1 and student_id = $2', [classId, childId]);
      if (!res.rowCount) throw new NotFoundException();
      await this.audit.log({ actorId: parentId, action: 'class.consent_withdrawn', entity: 'class', entityId: classId, ip, meta: { studentId: childId } }, c);
    });
  }

  /** Everything a parent sees about their children in one call. Honours the per-child view_progress permission. */
  async parentOverview(parentId: string) {
    const { rows: kids } = await this.db.query<any>(
      `select u.id, u.display_name, u.username, u.age_band, ps.permissions
       from parent_students ps join users u on u.id = ps.student_id where ps.parent_id = $1 order by u.created_at`,
      [parentId],
    );
    const sums = await this.progress.summaries(kids.map((k) => k.id));
    const { rows: classes } = await this.db.query<any>(
      `select cs.student_id, c.id as "classId", c.name as "className", s.name as school
       from class_students cs join classes c on c.id = cs.class_id join schools s on s.id = c.school_id
       where cs.student_id = any($1::uuid[])`,
      [kids.map((k) => k.id)],
    );
    return kids.map((k) => ({
      id: k.id,
      displayName: k.display_name,
      username: k.username,
      ageBand: k.age_band,
      progress: k.permissions?.view_progress === false ? null : (({ studentId, ...rest }) => rest)(sums.get(k.id)!),
      classes: classes.filter((c) => c.student_id === k.id).map(({ student_id, ...rest }) => rest),
    }));
  }
}
