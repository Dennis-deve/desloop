import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { DatabaseService } from '../db/database.service';
import { SafeguardingService } from '../staff/safeguarding.service';
import { avatar, CARING, contactDetail, firstName, isAdult, looksDistressed, person } from './common';

export type Band = '7-12' | '13-17' | 'adult';

/** Spaces are fixed and tied to one age band. There are no direct messages and no user-made groups. */
export const COMMUNITIES: { key: string; name: string; emoji: string; band: Band; blurb: string }[] = [
  { key: 'kids-builders', name: 'Little Builders', emoji: '🧱', band: '7-12', blurb: 'Share what you made today.' },
  { key: 'kids-robots', name: 'Robot Friends', emoji: '🤖', band: '7-12', blurb: 'Robots, games and puzzles.' },
  { key: 'teens-code', name: 'Code Club', emoji: '💻', band: '13-17', blurb: 'Code, websites and games.' },
  { key: 'teens-ideas', name: 'Ideas and Projects', emoji: '💡', band: '13-17', blurb: 'Team up on ideas, get feedback.' },
  { key: 'adults-learn', name: 'Adult Learners', emoji: '📚', band: 'adult', blurb: 'Learning tech at any stage of life.' },
  { key: 'adults-careers', name: 'Careers and Side Projects', emoji: '🧭', band: 'adult', blurb: 'Switching careers, freelancing and launching.' },
];

/** The only things a 7 to 12 year old can post. Pre-approved, so they appear straight away. */
export const PHRASES = [
  'I finished a lesson today! 🎉', 'I made my first program! 💻', 'My robot reached the flag! 🤖', 'I fixed a bug all by myself! 🐞',
  'I found something tricky. Any tips? 🤔', 'I am learning Python! 🐍', 'I made a game! 🎮', 'Good luck to everyone learning today! 🌟',
];

const AUTO_HIDE_REPORTS = 3;

@Injectable()
export class SocialService {
  constructor(private readonly db: DatabaseService, private readonly safeguarding: SafeguardingService) {}

  /** Minors need their parent to have switched this on. Adults take part on their own. */
  private async member(userId: string) {
    const p = await person(this.db, userId);
    if (!isAdult(p)) {
      const { rows } = await this.db.query('select enabled from social_consent where student_id = $1', [userId]);
      if (!rows[0]?.enabled) throw new ForbiddenException('Ask your parent or guardian to switch on desloop Social for you');
    }
    return p;
  }

  async communities(userId: string) {
    const p = await this.member(userId);
    return { band: p.band, communities: COMMUNITIES.filter((c) => c.band === p.band), phrases: p.band === '7-12' ? PHRASES : null };
  }

  private async ownCommunity(userId: string, key: string) {
    const p = await this.member(userId);
    const c = COMMUNITIES.find((x) => x.key === key);
    if (!c || c.band !== p.band) throw new NotFoundException('Not found'); // another band's space looks like it does not exist
    return { p, c };
  }

  async posts(userId: string, key: string) {
    const { p } = await this.ownCommunity(userId, key);
    return this.postsIn(p.id, key);
  }

  /** Posts in any space (a fixed community or a club). The caller has already checked that this person belongs there. */
  async postsIn(viewerId: string, key: string) {
    const { rows } = await this.db.query(
      `select sp.id, sp.body, sp.status, sp.created_at as "createdAt", sp.author_id = $2 as mine, u.display_name, sp.author_id
         from social_posts sp join users u on u.id = sp.author_id
        where sp.community = $1 and (sp.status = 'approved' or (sp.author_id = $2 and sp.status = 'pending'))
        order by sp.created_at desc limit 50`,
      [key, viewerId],
    );
    return {
      posts: rows.map((r: any) => ({ id: r.id, body: r.body, status: r.status, createdAt: r.createdAt, mine: r.mine, author: firstName(r.display_name), avatar: avatar(r.author_id) })),
    };
  }

  async post(userId: string, key: string, dto: { phraseId?: number; text?: string }) {
    const { p } = await this.ownCommunity(userId, key);
    return this.postIn(p, key, dto);
  }

  /** The same rules for every space: the age band decides what can be said, and what is checked. */
  async postIn(p: { id: string; band: Band }, key: string, dto: { phraseId?: number; text?: string }) {
    let body: string;
    let status: 'approved' | 'pending';
    if (p.band === '7-12') {
      const phrase = dto.phraseId === undefined ? undefined : PHRASES[dto.phraseId];
      if (!phrase) throw new BadRequestException('Pick one of the messages from the list');
      body = phrase;
      status = 'approved';
    } else {
      body = (dto.text ?? '').trim();
      if (body.length < 1 || body.length > 500) throw new BadRequestException('Write between 1 and 500 characters');
      if (looksDistressed(body)) {
        await this.safeguarding.distress(p.id, p.band, 'a community post'); // the words are not kept
        throw new UnprocessableEntityException({ code: 'distress', message: CARING });
      }
      const found = contactDetail(body);
      if (found) throw new UnprocessableEntityException({ code: 'contact', message: `Please take out ${found}. Contact details are never shared on desloop.` });
      status = p.band === 'adult' ? 'approved' : 'pending'; // teen posts wait for a human; adult posts can be reported and removed
    }
    const { rows } = await this.db.query(
      'insert into social_posts (community, band, author_id, body, status) values ($1, $2, $3, $4, $5) returning id, status',
      [key, p.band, p.id, body, status],
    );
    return rows[0];
  }

  async report(userId: string, postId: string, reason: string) {
    const p = await this.member(userId);
    const { rows } = await this.db.query('select band, author_id from social_posts where id = $1 and status = $2', [postId, 'approved']);
    if (!rows[0] || rows[0].band !== p.band) throw new NotFoundException('Not found');
    if (rows[0].author_id === p.id) throw new BadRequestException('You cannot report your own post');
    try {
      await this.db.query('insert into social_reports (post_id, reporter_id, reason) values ($1, $2, $3)', [postId, p.id, reason]);
    } catch (e: any) {
      if (e.code === '23505') throw new ConflictException('You have already reported this');
      throw e;
    }
    // Enough reports hide the post at once, before a person has looked at it.
    await this.db.query(
      `update social_posts set status = 'pending' where id = $1 and status = 'approved'
         and (select count(*) from social_reports where post_id = $1) >= $2`,
      [postId, AUTO_HIDE_REPORTS],
    );
    // Every report opens (or adds to) a safeguarding case. The adviser may hide a serious one until a person has looked. It never deletes.
    const post = (await this.db.query('select body, band, author_id from social_posts where id = $1', [postId])).rows[0];
    const reasons = (await this.db.query('select reason from social_reports where post_id = $1', [postId])).rows.map((r: any) => r.reason);
    const c = await this.safeguarding.open({
      source: 'report', refId: postId, subjectId: post.author_id, band: post.band,
      summary: `A community post was reported (${reasons.length} ${reasons.length === 1 ? 'report' : 'reports'}).`,
      text: post.body, reasons, reportCount: reasons.length,
    }).catch(() => null);
    if (c && (c.risk === 'high' || c.risk === 'critical')) await this.db.query(`update social_posts set status = 'pending' where id = $1 and status = 'approved'`, [postId]);
    return { reported: true };
  }

  // ---- Moderators (platform admin) ----
  async queue() {
    const { rows } = await this.db.query(
      `select sp.id, sp.community, sp.band, sp.body, sp.status, sp.created_at as "createdAt",
              (select count(*)::int from social_reports r where r.post_id = sp.id) as reports,
              (select string_agg(r.reason, ' | ') from social_reports r where r.post_id = sp.id) as reasons
         from social_posts sp
        where sp.status = 'pending' or (sp.status = 'approved' and exists (select 1 from social_reports r where r.post_id = sp.id))
        order by (select count(*) from social_reports r where r.post_id = sp.id) desc, sp.created_at asc limit 100`,
    );
    return { items: rows };
  }

  async decide(adminId: string, postId: string, to: 'approved' | 'rejected' | 'removed') {
    const { rowCount } = await this.db.query(
      `update social_posts set status = $2, decided_by = $3, decided_at = now() where id = $1`,
      [postId, to, adminId],
    );
    if (!rowCount) throw new NotFoundException();
    if (to === 'approved') await this.db.query('delete from social_reports where post_id = $1', [postId]); // reviewed and kept
    return { id: postId, status: to };
  }

  // ---- Parents ----
  async childrenFor(parentId: string) {
    const { rows } = await this.db.query(
      `select u.id, u.display_name as "displayName", u.age_band as "ageBand", coalesce(c.enabled, false) as enabled,
              (select count(*)::int from social_posts sp where sp.author_id = u.id and sp.created_at > now() - interval '7 days') as "postsThisWeek"
         from parent_students ps join users u on u.id = ps.student_id left join social_consent c on c.student_id = u.id
        where ps.parent_id = $1 order by u.display_name`,
      [parentId],
    );
    return { children: rows };
  }

  async setConsent(parentId: string, studentId: string, enabled: boolean) {
    const own = await this.db.query('select 1 from parent_students where parent_id = $1 and student_id = $2', [parentId, studentId]);
    if (!own.rowCount) throw new NotFoundException();
    await this.db.query(
      `insert into social_consent (student_id, parent_id, enabled) values ($1, $2, $3)
       on conflict (student_id) do update set enabled = excluded.enabled, parent_id = excluded.parent_id, updated_at = now()`,
      [studentId, parentId, enabled],
    );
    return { studentId, enabled };
  }
}
