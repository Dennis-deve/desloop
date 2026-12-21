import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../db/database.service';
import { avatar, firstName, isAdult, person } from './common';
import { SocialService } from './social';

/**
 * Teams and clubs. The rules that keep them safe are enforced here, not in the screen:
 *  - a club is run by at least two vetted adults, so no adult is ever alone with children;
 *  - a club belongs to one age band, and members must be in it;
 *  - a child needs a parent's consent for Social, and a leader's approval, to join;
 *  - there are no private messages and no off-platform contact; club posts go through the Social pipeline
 *    (pre-set phrases for 7-12, pre-moderation for teens, reports for everyone);
 *  - adults lead and moderate, but never post in a children's club. Only members of that band do.
 */
@Injectable()
export class ClubService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, private readonly social: SocialService) {}

  private async adult(userId: string) {
    const p = await person(this.db, userId);
    if (!isAdult(p)) throw new ForbiddenException('Only adults can lead a club');
    return p;
  }
  private key = (id: string) => `club:${id}`;

  // ---- Leaders ----
  async leaderStatus(userId: string) {
    const { rows } = await this.db.query('select status, statement from club_leaders where user_id = $1', [userId]);
    return rows[0] ?? { status: 'none' };
  }

  async applyLeader(userId: string, statement: string, confirm18: boolean) {
    await this.adult(userId);
    if (!confirm18) throw new BadRequestException('Please confirm you are 18 or older');
    await this.db.query(
      `insert into club_leaders (user_id, statement) values ($1, $2)
       on conflict (user_id) do update set statement = excluded.statement, status = case when club_leaders.status = 'vetted' then 'vetted' else 'pending' end`,
      [userId, statement],
    );
    return this.leaderStatus(userId);
  }

  async leaderQueue() {
    const { rows } = await this.db.query(`select l.user_id as "userId", u.display_name as name, l.statement from club_leaders l join users u on u.id = l.user_id where l.status = 'pending' order by l.created_at`);
    return { leaders: rows };
  }

  async vetLeader(leadId: string, userId: string, ok: boolean) {
    const { rowCount } = await this.db.query(`update club_leaders set status = $2, reviewed_by = $3 where user_id = $1`, [userId, ok ? 'vetted' : 'rejected', leadId]);
    if (!rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: leadId, action: ok ? 'clubs.leader_vetted' : 'clubs.leader_rejected', entity: 'user', entityId: userId });
    return { userId, status: ok ? 'vetted' : 'rejected' };
  }

  // ---- Creating a club ----
  async create(userId: string, dto: { name: string; blurb: string; band: '7-12' | '13-17' | 'adult'; coLeaderEmail: string }) {
    await this.adult(userId);
    if ((await this.leaderStatus(userId)).status !== 'vetted') throw new ForbiddenException('You can start a club once desloop has vetted you as a club leader');
    const co = (await this.db.query<{ id: string; status: string | null }>(
      `select u.id, l.status from users u left join club_leaders l on l.user_id = u.id where u.email = $1 and u.status = 'active'`, [dto.coLeaderEmail.toLowerCase()])).rows[0];
    if (!co || co.id === userId || co.status !== 'vetted') throw new BadRequestException('A club needs a second leader who has also been vetted. Ask them to apply first.');
    return this.db.tx(async (c) => {
      const club = (await c.query<{ id: string }>(`insert into clubs (name, blurb, band, created_by) values ($1, $2, $3, $4) returning id`, [dto.name, dto.blurb, dto.band, userId])).rows[0];
      await c.query('insert into club_leads (club_id, user_id, accepted) values ($1, $2, true), ($1, $3, false)', [club.id, userId, co.id]);
      await this.audit.log({ actorId: userId, action: 'clubs.created', entity: 'club', entityId: club.id }, c);
      return { id: club.id, status: 'pending' };
    });
  }

  async acceptLead(userId: string, clubId: string) {
    const r = await this.db.query('update club_leads set accepted = true where club_id = $1 and user_id = $2', [clubId, userId]);
    if (!r.rowCount) throw new NotFoundException();
    return { accepted: true };
  }

  // ---- Staff ----
  async clubQueue() {
    const { rows } = await this.db.query(
      `select c.id, c.name, c.blurb, c.band, c.status,
              (select count(*)::int from club_leads l where l.club_id = c.id and l.accepted) as leaders
         from clubs c where c.status = 'pending' order by c.created_at`);
    return { clubs: rows };
  }

  async decideClub(staffId: string, clubId: string, to: 'active' | 'suspended') {
    const c = (await this.db.query<{ leaders: number }>(`select (select count(*)::int from club_leads l where l.club_id = c.id and l.accepted) as leaders from clubs c where c.id = $1`, [clubId])).rows[0];
    if (!c) throw new NotFoundException();
    if (to === 'active' && c.leaders < 2) throw new ConflictException('A club needs two leaders who have accepted before it can open');
    await this.db.query('update clubs set status = $2, decided_by = $3 where id = $1', [clubId, to, staffId]);
    await this.audit.log({ actorId: staffId, action: `clubs.${to === 'active' ? 'approved' : 'suspended'}`, entity: 'club', entityId: clubId });
    return { id: clubId, status: to };
  }

  // ---- Members ----
  private async eligible(userId: string, band: string) {
    const p = await person(this.db, userId);
    if (p.band !== band) throw new NotFoundException('Not found'); // another band's club looks like it does not exist
    if (!isAdult(p)) {
      const { rows } = await this.db.query('select enabled from social_consent where student_id = $1', [userId]);
      if (!rows[0]?.enabled) throw new ForbiddenException('Ask your parent or guardian to switch on desloop Social for you');
    }
    return p;
  }

  async browse(userId: string) {
    const p = await person(this.db, userId);
    const { rows } = await this.db.query(
      `select c.id, c.name, c.blurb, m.status as "myStatus",
              (select count(*)::int from club_members x where x.club_id = c.id and x.status = 'member') as members,
              exists (select 1 from club_leads l where l.club_id = c.id and l.user_id = $1 and l.accepted) as "iLead"
         from clubs c left join club_members m on m.club_id = c.id and m.user_id = $1
        where c.status = 'active' and c.band = $2 order by c.name`, [userId, p.band]);
    return { band: p.band, clubs: rows };
  }

  async join(userId: string, clubId: string) {
    const c = (await this.db.query<{ band: string }>(`select band from clubs where id = $1 and status = 'active'`, [clubId])).rows[0];
    if (!c) throw new NotFoundException();
    await this.eligible(userId, c.band);
    if ((await this.db.query('select 1 from club_leads where club_id = $1 and user_id = $2', [clubId, userId])).rowCount) throw new BadRequestException('You lead this club');
    try {
      await this.db.query(`insert into club_members (club_id, user_id) values ($1, $2)`, [clubId, userId]);
    } catch (e: any) {
      if (e.code === '23505') {
        const r = await this.db.query(`update club_members set status = 'requested' where club_id = $1 and user_id = $2 and status in ('declined', 'removed')`, [clubId, userId]);
        if (!r.rowCount) throw new ConflictException('You have already asked to join');
      } else throw e;
    }
    return { status: 'requested' };
  }

  async leave(userId: string, clubId: string) {
    await this.db.query(`update club_members set status = 'removed' where club_id = $1 and user_id = $2 and status in ('member', 'requested')`, [clubId, userId]);
    return { left: true };
  }

  // ---- Leaders ----
  private async leads(userId: string, clubId: string) {
    const r = await this.db.query(`select 1 from club_leads l join clubs c on c.id = l.club_id where l.club_id = $1 and l.user_id = $2 and l.accepted and c.status = 'active'`, [clubId, userId]);
    if (!r.rowCount) throw new NotFoundException();
  }

  async mine(userId: string) {
    const { rows } = await this.db.query(
      `select c.id, c.name, c.band, c.status, l.accepted,
              (select count(*)::int from club_members x where x.club_id = c.id and x.status = 'member') as members,
              (select count(*)::int from club_leads x where x.club_id = c.id and x.accepted) as leaders
         from club_leads l join clubs c on c.id = l.club_id where l.user_id = $1 order by c.created_at desc`, [userId]);
    return { clubs: rows };
  }

  /** Leaders see first names and avatars only. Never an email, never a username. */
  async roster(userId: string, clubId: string) {
    await this.leads(userId, clubId);
    const { rows } = await this.db.query(
      `select m.user_id as id, u.display_name as name, m.status from club_members m join users u on u.id = m.user_id where m.club_id = $1 and m.status in ('requested', 'member') order by m.status desc, u.display_name`, [clubId]);
    return { members: rows.map((r: any) => ({ id: r.id, name: firstName(r.name), avatar: avatar(r.id), status: r.status })) };
  }

  async decideMember(userId: string, clubId: string, memberId: string, to: 'member' | 'declined' | 'removed') {
    await this.leads(userId, clubId);
    const r = await this.db.query('update club_members set status = $3 where club_id = $1 and user_id = $2', [clubId, memberId, to]);
    if (!r.rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: userId, action: `clubs.member_${to}`, entity: 'club', entityId: clubId, meta: { memberId } });
    return { memberId, status: to };
  }

  // ---- Club posts ----
  private async space(userId: string, clubId: string) {
    const c = (await this.db.query<{ band: string }>(`select band from clubs where id = $1 and status = 'active'`, [clubId])).rows[0];
    if (!c) throw new NotFoundException();
    const lead = (await this.db.query('select 1 from club_leads where club_id = $1 and user_id = $2 and accepted', [clubId, userId])).rowCount! > 0;
    const member = (await this.db.query(`select 1 from club_members where club_id = $1 and user_id = $2 and status = 'member'`, [clubId, userId])).rowCount! > 0;
    if (!lead && !member) throw new NotFoundException();
    return { band: c.band as '7-12' | '13-17' | 'adult', lead };
  }

  async posts(userId: string, clubId: string) {
    await this.space(userId, clubId);
    return this.social.postsIn(userId, this.key(clubId));
  }

  async post(userId: string, clubId: string, dto: { phraseId?: number; text?: string }) {
    const s = await this.space(userId, clubId);
    if (s.lead && s.band !== 'adult') throw new ForbiddenException('Leaders cannot post in a children\'s club. Members post; leaders keep it safe.');
    return this.social.postIn({ id: userId, band: s.band }, this.key(clubId), dto);
  }

  async phrases(userId: string, clubId: string) {
    const s = await this.space(userId, clubId);
    return { band: s.band, lead: s.lead };
  }
}
