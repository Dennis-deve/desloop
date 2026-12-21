import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../db/database.service';
import { avatar, firstName, isAdult, person } from './common';

/** Preparation only. Nothing here offers, sells or arranges shares or investment. */
export const READINESS = [
  { key: 'problem', text: 'I can say the problem in one sentence.' },
  { key: 'customers', text: 'I have talked to at least five real customers.' },
  { key: 'numbers', text: 'I know my costs and my break-even point.' },
  { key: 'pricing', text: 'My price is based on cost and what people will pay.' },
  { key: 'legal', text: 'I know what registration, tax and data-protection rules apply to me.' },
  { key: 'team', text: 'I know who does what, and what we agreed in writing.' },
  { key: 'pitch', text: 'I can pitch it in two minutes without reading.' },
  { key: 'risks', text: 'I have listed my three biggest risks and what I will do about each.' },
];

@Injectable()
export class VenturesService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService) {}

  private async adult(userId: string) {
    const p = await person(this.db, userId);
    if (!isAdult(p)) throw new ForbiddenException('Ventures is for adults (18 or older)');
    return p;
  }

  async mine(userId: string) {
    await this.adult(userId);
    const v = await this.db.query('select name, pitch, checklist from venture_profiles where founder_id = $1', [userId]);
    const m = await this.db.query('select status, expertise, conflicts from venture_mentors where user_id = $1', [userId]);
    const intros = await this.db.query(
      `select i.id, i.status, i.message, i.created_at as "createdAt", u.display_name as mentor
         from venture_intros i join users u on u.id = i.mentor_id where i.founder_id = $1 order by i.created_at desc`, [userId]);
    const asked = await this.db.query(
      `select i.id, i.status, i.message, i.created_at as "createdAt", v.name as venture, u.display_name as founder,
              case when i.status = 'accepted' and i.share_email then u.email end as "founderEmail"
         from venture_intros i join users u on u.id = i.founder_id left join venture_profiles v on v.founder_id = i.founder_id
        where i.mentor_id = $1 and exists (select 1 from venture_mentors vm where vm.user_id = $1 and vm.status = 'vetted') order by i.created_at desc`, [userId]);
    const checklist = v.rows[0]?.checklist ?? {};
    return {
      readiness: READINESS,
      venture: v.rows[0] ? { ...v.rows[0], done: READINESS.filter((r) => checklist[r.key]).length, total: READINESS.length } : null,
      mentor: m.rows[0] ?? null,
      introsSent: intros.rows,
      introsReceived: asked.rows.map((r: any) => ({ ...r, founder: firstName(r.founder) })),
    };
  }

  async saveVenture(userId: string, dto: { name: string; pitch: string; checklist: Record<string, boolean> }) {
    await this.adult(userId);
    const known = new Set(READINESS.map((r) => r.key));
    const checklist = Object.fromEntries(Object.entries(dto.checklist).filter(([k]) => known.has(k)).map(([k, v]) => [k, !!v]));
    await this.db.query(
      `insert into venture_profiles (founder_id, name, pitch, checklist) values ($1, $2, $3, $4)
       on conflict (founder_id) do update set name = excluded.name, pitch = excluded.pitch, checklist = excluded.checklist, updated_at = now()`,
      [userId, dto.name, dto.pitch, JSON.stringify(checklist)],
    );
    return { saved: true };
  }

  async applyMentor(userId: string, dto: { expertise: string; conflicts: string; confirm18: boolean }) {
    await this.adult(userId);
    if (!dto.confirm18) throw new BadRequestException('Please confirm you are 18 or older');
    await this.db.query(
      `insert into venture_mentors (user_id, expertise, conflicts) values ($1, $2, $3)
       on conflict (user_id) do update set expertise = excluded.expertise, conflicts = excluded.conflicts, status = 'pending'`,
      [userId, dto.expertise, dto.conflicts],
    );
    return { status: 'pending' };
  }

  /** Mentors are shown by first name, expertise and any conflicts of interest. Never an email address. */
  async mentors(userId: string) {
    await this.adult(userId);
    const { rows } = await this.db.query(
      `select m.user_id as id, u.display_name, m.expertise, m.conflicts from venture_mentors m join users u on u.id = m.user_id
        where m.status = 'vetted' and m.user_id <> $1 order by u.display_name`, [userId]);
    return { mentors: rows.map((r: any) => ({ id: r.id, name: firstName(r.display_name), avatar: avatar(r.id), expertise: r.expertise, conflicts: r.conflicts })) };
  }

  /** The founder asks; nothing about them is shared with the mentor beyond first name and venture name until the mentor accepts and the founder has asked. */
  async requestIntro(userId: string, mentorId: string, message: string, shareEmail: boolean) {
    await this.adult(userId);
    const v = await this.db.query('select 1 from venture_profiles where founder_id = $1', [userId]);
    if (!v.rowCount) throw new BadRequestException('Save your venture first');
    const m = await this.db.query(`select 1 from venture_mentors where user_id = $1 and status = 'vetted'`, [mentorId]);
    if (!m.rowCount || mentorId === userId) throw new NotFoundException('Mentor not found');
    try {
      await this.db.query('insert into venture_intros (founder_id, mentor_id, message, share_email) values ($1, $2, $3, $4)', [userId, mentorId, message, shareEmail]);
    } catch (e: any) {
      if (e.code === '23505') throw new ConflictException('You have already asked this mentor');
      throw e;
    }
    return { requested: true };
  }

  async answerIntro(mentorId: string, introId: string, accept: boolean) {
    const { rowCount } = await this.db.query(
      `update venture_intros set status = $3 where id = $1 and mentor_id = $2 and status = 'requested'`, [introId, mentorId, accept ? 'accepted' : 'declined']);
    if (!rowCount) throw new NotFoundException();
    return { id: introId, status: accept ? 'accepted' : 'declined' };
  }

  // ---- Admin vetting ----
  async mentorQueue() {
    const { rows } = await this.db.query(
      `select m.user_id as "userId", u.display_name as name, m.expertise, m.conflicts from venture_mentors m join users u on u.id = m.user_id where m.status = 'pending' order by m.created_at`);
    return { mentors: rows };
  }

  async vet(adminId: string, userId: string, ok: boolean) {
    const { rowCount } = await this.db.query(`update venture_mentors set status = $2, reviewed_by = $3 where user_id = $1`, [userId, ok ? 'vetted' : 'rejected', adminId]);
    if (!rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: adminId, action: ok ? 'ventures.mentor_vetted' : 'ventures.mentor_rejected', entity: 'user', entityId: userId });
    return { userId, status: ok ? 'vetted' : 'rejected' };
  }
}
