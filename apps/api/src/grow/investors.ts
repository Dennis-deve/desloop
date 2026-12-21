import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../db/database.service';
import { avatar, firstName, isAdult, person } from './common';
import { READINESS } from './ventures';

export const MIN_READY = 6; // of 8 readiness items

/**
 * Introductions only. desloop does not offer, sell, arrange or advise on investments, holds no money,
 * takes no success fee and runs no deal room. A vetted investor and a ready founder can be introduced
 * if both agree. Everything after the introduction happens outside desloop, between adults.
 */
@Injectable()
export class InvestorService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService) {}

  private async adult(userId: string) {
    const p = await person(this.db, userId);
    if (!isAdult(p)) throw new ForbiddenException('Investor introductions are for adults (18 or older)');
    return p;
  }

  async mine(userId: string) {
    await this.adult(userId);
    const inv = (await this.db.query('select firm, focus, evidence, conflicts, status from investor_profiles where user_id = $1', [userId])).rows[0] ?? null;
    const v = (await this.db.query('select checklist from venture_profiles where founder_id = $1', [userId])).rows[0];
    const done = v ? READINESS.filter((r) => v.checklist?.[r.key]).length : 0;
    const sent = (await this.db.query(
      `select i.id, i.status, i.message, i.created_at as "createdAt", p.firm from investor_intros i join investor_profiles p on p.user_id = i.investor_id where i.founder_id = $1 order by i.created_at desc`, [userId])).rows;
    const received = inv?.status === 'vetted' ? (await this.db.query(
      `select i.id, i.status, i.message, i.created_at as "createdAt", vp.name as venture, u.display_name as founder,
              case when i.status = 'accepted' and i.share_email then u.email end as "founderEmail"
         from investor_intros i join users u on u.id = i.founder_id left join venture_profiles vp on vp.founder_id = i.founder_id
        where i.investor_id = $1 order by i.created_at desc`, [userId])).rows.map((r: any) => ({ ...r, founder: firstName(r.founder) })) : [];
    return { investor: inv, ready: { done, total: READINESS.length, needed: MIN_READY, ok: done >= MIN_READY }, introsSent: sent, introsReceived: received,
      notice: 'desloop does not offer, sell or arrange investments, holds no money and takes no fee. These are introductions between adults. Get your own legal and financial advice.' };
  }

  async apply(userId: string, dto: { firm: string; focus: string; evidence: string; conflicts: string; confirm18: boolean }) {
    await this.adult(userId);
    if (!dto.confirm18) throw new BadRequestException('Please confirm you are 18 or older');
    await this.db.query(
      `insert into investor_profiles (user_id, firm, focus, evidence, conflicts) values ($1, $2, $3, $4, $5)
       on conflict (user_id) do update set firm = excluded.firm, focus = excluded.focus, evidence = excluded.evidence, conflicts = excluded.conflicts, status = 'pending'`,
      [userId, dto.firm, dto.focus, dto.evidence, dto.conflicts]);
    return { status: 'pending' };
  }

  async investors(userId: string) {
    await this.adult(userId);
    const { rows } = await this.db.query(`select user_id as id, display_name, firm, focus, conflicts from investor_profiles p join users u on u.id = p.user_id where p.status = 'vetted' and p.user_id <> $1 order by firm`, [userId]);
    return { investors: rows.map((r: any) => ({ id: r.id, name: firstName(r.display_name), avatar: avatar(r.id), firm: r.firm, focus: r.focus, conflicts: r.conflicts })) };
  }

  async request(userId: string, investorId: string, message: string, shareEmail: boolean) {
    await this.adult(userId);
    const ok = await this.db.query(`select 1 from investor_profiles where user_id = $1 and status = 'vetted'`, [investorId]);
    if (!ok.rowCount || investorId === userId) throw new NotFoundException('Investor not found');
    const v = (await this.db.query('select checklist from venture_profiles where founder_id = $1', [userId])).rows[0];
    if (!v) throw new BadRequestException('Save your venture first (Ventures)');
    if (READINESS.filter((r) => v.checklist?.[r.key]).length < MIN_READY) throw new ConflictException(`Finish at least ${MIN_READY} of the ${READINESS.length} readiness items first`);
    try {
      await this.db.query('insert into investor_intros (founder_id, investor_id, message, share_email) values ($1, $2, $3, $4)', [userId, investorId, message, shareEmail]);
    } catch (e: any) {
      if (e.code === '23505') throw new ConflictException('You have already asked this investor');
      throw e;
    }
    await this.audit.log({ actorId: userId, action: 'investors.intro_requested', entity: 'user', entityId: investorId });
    return { requested: true };
  }

  async answer(investorId: string, introId: string, accept: boolean) {
    const r = await this.db.query(`update investor_intros set status = $3 where id = $1 and investor_id = $2 and status = 'requested'`, [introId, investorId, accept ? 'accepted' : 'declined']);
    if (!r.rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: investorId, action: accept ? 'investors.intro_accepted' : 'investors.intro_declined', entity: 'investor_intro', entityId: introId });
    return { id: introId, status: accept ? 'accepted' : 'declined' };
  }

  async queue() {
    const { rows } = await this.db.query(`select p.user_id as "userId", u.display_name as name, p.firm, p.focus, p.evidence, p.conflicts from investor_profiles p join users u on u.id = p.user_id where p.status = 'pending' order by p.created_at`);
    return { investors: rows };
  }

  async vet(leadId: string, userId: string, ok: boolean) {
    const r = await this.db.query(`update investor_profiles set status = $2, reviewed_by = $3 where user_id = $1`, [userId, ok ? 'vetted' : 'rejected', leadId]);
    if (!r.rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: leadId, action: ok ? 'investors.vetted' : 'investors.rejected', entity: 'user', entityId: userId });
    return { userId, status: ok ? 'vetted' : 'rejected' };
  }
}
