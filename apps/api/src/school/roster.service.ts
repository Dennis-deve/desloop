import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../common/password';
import { DatabaseService, Queryable } from '../db/database.service';
import { SchoolApprovalService } from '../governance/school-approval.service';

const PW = 'abcdefghjkmnpqrstuvwxyz23456789';
const pw = () => Array.from({ length: 8 }, () => PW[randomInt(PW.length)]).join('');
const CLAIM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const claim = () => Array.from({ length: 8 }, () => CLAIM[randomInt(CLAIM.length)]).join('');
const slug = (n: string) => (n.split(/\s+/)[0] || 'pupil').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 10) || 'pupil';

export interface RosterRow { displayName: string; ageBand: '7-12' | '13-17' }

@Injectable()
export class RosterService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService) {}

  /** The class's teacher, or the admin who owns the school the class belongs to. */
  private async allowed(q: Queryable, userId: string, role: string, classId: string) {
    const { rows } = await q.query<{ id: string; name: string; school_id: string; teacher_id: string; owner: string }>(
      'select c.id, c.name, c.school_id, c.teacher_id, s.created_by as owner from classes c join schools s on s.id = c.school_id where c.id = $1 and not c.archived', [classId]);
    const c = rows[0];
    if (!c || !((role === 'teacher' && c.teacher_id === userId) || (role === 'school_admin' && c.owner === userId))) throw new NotFoundException();
    return c;
  }

  /** Creates pupil accounts and puts them in the class. Passwords are returned once, here, and never stored in plain text. */
  async bulkCreate(userId: string, role: string, classId: string, rows: RosterRow[], ip?: string) {
    const cls = await this.allowed(this.db, userId, role, classId);
    const hashes = await Promise.all(rows.map(() => { const p = pw(); return hashPassword(p).then((h) => ({ p, h })); }));
    return this.db.tx(async (c) => {
      await SchoolApprovalService.assertCanEnrol(c, cls.school_id, rows.length);
      const out: { displayName: string; username: string; password: string; claimCode: string; ageBand: string }[] = [];
      for (let i = 0; i < rows.length; i++) {
        let id = '', username = '', code = '';
        for (let attempt = 0; attempt < 8 && !id; attempt++) {
          username = `${slug(rows[i].displayName)}${randomInt(1000, 10000)}`; code = claim();
          const r = await c.query<{ id: string }>(
            `insert into users (role, username, password_hash, display_name, age_band, created_by, managed_by_school, claim_code)
             values ('student', $1, $2, $3, $4, $5, $6, $7) on conflict do nothing returning id`,
            [username, hashes[i].h, rows[i].displayName.trim(), rows[i].ageBand, userId, cls.school_id, code]);
          id = r.rows[0]?.id ?? '';
        }
        if (!id) throw new BadRequestException('Could not make a free username, please try again');
        await c.query(`insert into class_students (class_id, student_id, consented_by, consent_basis) values ($1,$2,$3,'school')`, [classId, id, userId]);
        out.push({ displayName: rows[i].displayName.trim(), username, password: hashes[i].p, claimCode: code, ageBand: rows[i].ageBand });
      }
      await this.audit.log({ actorId: userId, action: 'school.students_created', entity: 'class', entityId: classId, ip, meta: { count: rows.length, attestedParentConsent: true } }, c);
      return { className: cls.name, students: out };
    });
  }

  async resetPassword(userId: string, role: string, classId: string, studentId: string, ip?: string) {
    await this.allowed(this.db, userId, role, classId);
    const p = pw(); const h = await hashPassword(p);
    const r = await this.db.query(
      `update users set password_hash = $1, failed_logins = 0, locked_until = null where id = $2 and managed_by_school is not null
         and exists (select 1 from class_students where class_id = $3 and student_id = $2)`, [h, studentId, classId]);
    if (!r.rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: userId, action: 'school.student_password_reset', entity: 'user', entityId: studentId, ip });
    return { password: p };
  }

  /** A parent links a school-made account to themselves with the printed claim code. */
  async claim(parentId: string, code: string, ip?: string) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ id: string; display_name: string }>('select id, display_name from users where claim_code = $1 and role = \'student\' for update', [code.toUpperCase().trim()]);
      if (!rows[0]) throw new NotFoundException('That code was not found');
      await c.query('insert into parent_students (parent_id, student_id) values ($1,$2) on conflict do nothing', [parentId, rows[0].id]);
      await c.query('update users set claim_code = null where id = $1', [rows[0].id]);
      await c.query(`update class_students set consent_basis = 'parent', consented_by = $2 where student_id = $1`, [rows[0].id, parentId]);
      await this.audit.log({ actorId: parentId, action: 'child.claimed', entity: 'user', entityId: rows[0].id, ip }, c);
      return { id: rows[0].id, displayName: rows[0].display_name };
    });
  }
}
