import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../db/database.service';
import { avatar, firstName, isAdult, person } from './common';

/**
 * The recruitment portal. Only adults can be listed, and only if they switch it on. Recruiters are verified by a person.
 * A recruiter sees a first name, a headline and skills. An email address is shared only if the learner accepts and chooses to.
 * Children and teenagers are never listed, searched or contacted.
 */
@Injectable()
export class TalentService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService) {}

  private async adult(userId: string) {
    const p = await person(this.db, userId);
    if (!isAdult(p)) throw new ForbiddenException('The talent portal is for adults (18 or older)');
    return p;
  }

  async mine(userId: string) {
    await this.adult(userId);
    const profile = (await this.db.query('select headline, skills, visible from talent_profiles where user_id = $1', [userId])).rows[0] ?? null;
    const recruiter = (await this.db.query('select company, purpose, status from recruiters where user_id = $1', [userId])).rows[0] ?? null;
    const requests = (await this.db.query(
      `select t.id, t.status, t.message, t.created_at as "createdAt", r.company from talent_contacts t join recruiters r on r.user_id = t.recruiter_id where t.talent_id = $1 order by t.created_at desc`, [userId])).rows;
    const sent = recruiter?.status === 'verified' ? (await this.db.query(
      `select t.id, t.status, t.message, p.headline, u.display_name as name,
              case when t.status = 'accepted' and t.share_email then u.email end as email
         from talent_contacts t join users u on u.id = t.talent_id join talent_profiles p on p.user_id = t.talent_id where t.recruiter_id = $1 order by t.created_at desc`, [userId])).rows.map((r: any) => ({ ...r, name: firstName(r.name) })) : [];
    return { profile, recruiter, requests, sent };
  }

  async saveProfile(userId: string, dto: { headline: string; skills: string; visible: boolean }) {
    await this.adult(userId);
    await this.db.query(
      `insert into talent_profiles (user_id, headline, skills, visible) values ($1, $2, $3, $4)
       on conflict (user_id) do update set headline = excluded.headline, skills = excluded.skills, visible = excluded.visible, updated_at = now()`,
      [userId, dto.headline, dto.skills, dto.visible]);
    return { saved: true };
  }

  async applyRecruiter(userId: string, dto: { company: string; purpose: string; confirm18: boolean }) {
    await this.adult(userId);
    if (!dto.confirm18) throw new BadRequestException('Please confirm you are 18 or older');
    await this.db.query(
      `insert into recruiters (user_id, company, purpose) values ($1, $2, $3)
       on conflict (user_id) do update set company = excluded.company, purpose = excluded.purpose, status = case when recruiters.status = 'verified' then 'verified' else 'pending' end`,
      [userId, dto.company, dto.purpose]);
    return { status: 'pending' };
  }

  private async verified(userId: string) {
    const r = await this.db.query(`select 1 from recruiters where user_id = $1 and status = 'verified'`, [userId]);
    if (!r.rowCount) throw new ForbiddenException('Recruiters are verified by desloop first');
  }

  async search(userId: string, q: string) {
    await this.verified(userId);
    const like = `%${q.replace(/[%_\\]/g, '')}%`;
    const { rows } = await this.db.query(
      `select p.user_id as id, u.display_name as name, p.headline, p.skills from talent_profiles p join users u on u.id = p.user_id
        where p.visible and u.status = 'active' and u.age_band = 'adult' and ($1 = '%%' or p.skills ilike $1 or p.headline ilike $1) order by p.updated_at desc limit 50`, [like]);
    return { talent: rows.map((r: any) => ({ id: r.id, name: firstName(r.name), avatar: avatar(r.id), headline: r.headline, skills: r.skills })) };
  }

  async contact(userId: string, talentId: string, message: string, shareEmail: boolean) {
    await this.verified(userId);
    const ok = await this.db.query(`select 1 from talent_profiles p join users u on u.id = p.user_id where p.user_id = $1 and p.visible and u.status = 'active' and u.age_band = 'adult'`, [talentId]);
    if (!ok.rowCount) throw new NotFoundException();
    try {
      await this.db.query('insert into talent_contacts (recruiter_id, talent_id, message, share_email) values ($1, $2, $3, $4)', [userId, talentId, message, shareEmail]);
    } catch (e: any) {
      if (e.code === '23505') throw new ConflictException('You have already contacted this person');
      throw e;
    }
    await this.audit.log({ actorId: userId, action: 'talent.contacted', entity: 'user', entityId: talentId });
    return { requested: true };
  }

  /** The learner decides whether to answer, and whether the recruiter's request may include their email. */
  async answer(userId: string, id: string, accept: boolean, shareEmail: boolean) {
    const r = await this.db.query(`update talent_contacts set status = $3, share_email = $4 where id = $1 and talent_id = $2 and status = 'requested'`, [id, userId, accept ? 'accepted' : 'declined', accept && shareEmail]);
    if (!r.rowCount) throw new NotFoundException();
    return { id, status: accept ? 'accepted' : 'declined' };
  }

  async queue() {
    const { rows } = await this.db.query(`select r.user_id as "userId", u.display_name as name, r.company, r.purpose from recruiters r join users u on u.id = r.user_id where r.status = 'pending' order by r.created_at`);
    return { recruiters: rows };
  }

  async verify(leadId: string, userId: string, ok: boolean) {
    const r = await this.db.query(`update recruiters set status = $2, reviewed_by = $3 where user_id = $1`, [userId, ok ? 'verified' : 'rejected', leadId]);
    if (!r.rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: leadId, action: ok ? 'talent.recruiter_verified' : 'talent.recruiter_rejected', entity: 'user', entityId: userId });
    return { userId, status: ok ? 'verified' : 'rejected' };
  }
}
