import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../db/database.service';

export interface OlyQuestion { prompt: string; choices: string[]; answer: number; points?: number }
export interface OlyInput { title: string; description: string; division: '7-12' | '13-17' | 'adult'; opensAt: string; closesAt: string; minutes: number; questions: OlyQuestion[]; published: boolean }

/** Timed quiz contests. The answers never leave the server until a learner has handed in their own. */
@Injectable()
export class OlympiadsService {
  constructor(private readonly db: DatabaseService) {}

  private async band(userId: string): Promise<string | null> {
    return (await this.db.query('select age_band from users where id = $1', [userId])).rows[0]?.age_band ?? null;
  }
  private validate(i: OlyInput) {
    if (new Date(i.closesAt) <= new Date(i.opensAt)) throw new BadRequestException('It must close after it opens');
    for (const q of i.questions) if (q.answer < 0 || q.answer >= q.choices.length) throw new BadRequestException('Every answer must point at one of its choices');
  }

  async create(adminId: string, i: OlyInput) {
    this.validate(i);
    const r = await this.db.query(
      `insert into olympiads (title, description, division, opens_at, closes_at, minutes, questions, published, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [i.title, i.description, i.division, i.opensAt, i.closesAt, i.minutes, JSON.stringify(i.questions), i.published, adminId]);
    return { id: r.rows[0].id };
  }
  async update(id: string, i: OlyInput) {
    this.validate(i);
    if ((await this.db.query('select 1 from olympiad_entries where olympiad_id = $1 limit 1', [id])).rowCount) throw new ConflictException('People have already started, so the questions can no longer change. You can still publish or unpublish.');
    const r = await this.db.query(
      `update olympiads set title=$2, description=$3, division=$4, opens_at=$5, closes_at=$6, minutes=$7, questions=$8, published=$9 where id=$1`,
      [id, i.title, i.description, i.division, i.opensAt, i.closesAt, i.minutes, JSON.stringify(i.questions), i.published]);
    if (!r.rowCount) throw new NotFoundException();
    return { ok: true };
  }
  async adminList() {
    return (await this.db.query(`select o.id, o.title, o.division, o.opens_at as "opensAt", o.closes_at as "closesAt", o.published, jsonb_array_length(o.questions) as questions,
      (select count(*)::int from olympiad_entries e where e.olympiad_id = o.id) as entries from olympiads o order by o.opens_at desc`)).rows;
  }

  /** What this person may see: published contests for their own division. */
  async list(userId: string, role: string) {
    const band = role === 'student' ? await this.band(userId) : 'adult';
    const rows = (await this.db.query(
      `select o.id, o.title, o.description, o.division, o.opens_at as "opensAt", o.closes_at as "closesAt", o.minutes, jsonb_array_length(o.questions) as questions,
              e.started_at as "startedAt", e.submitted_at as "submittedAt", e.score, e.max_score as "maxScore"
         from olympiads o left join olympiad_entries e on e.olympiad_id = o.id and e.user_id = $1
        where o.published and o.division = $2 order by o.opens_at desc`, [userId, band])).rows;
    const now = Date.now();
    return rows.map((r: any) => ({ ...r, state: r.submittedAt ? 'done' : now < +new Date(r.opensAt) ? 'soon' : now > +new Date(r.closesAt) ? 'closed' : r.startedAt ? 'running' : 'open' }));
  }

  /** Starting begins the clock. The questions are sent without their answers. */
  async start(userId: string, id: string) {
    const o = await this.mine(userId, id);
    const now = Date.now();
    if (now < +o.opens_at) throw new ForbiddenException('This has not opened yet');
    if (now > +o.closes_at) throw new ForbiddenException('This contest has closed');
    const ins = await this.db.query(`insert into olympiad_entries (olympiad_id, user_id) values ($1,$2) on conflict do nothing returning started_at`, [id, userId]);
    const entry = (await this.db.query('select started_at, submitted_at from olympiad_entries where olympiad_id=$1 and user_id=$2', [id, userId])).rows[0];
    if (entry.submitted_at) throw new ConflictException('You have already handed this in');
    void ins;
    const deadline = Math.min(+entry.started_at + o.minutes * 60_000, +o.closes_at);
    return {
      id, title: o.title, deadline: new Date(deadline).toISOString(),
      questions: (o.questions as OlyQuestion[]).map((q) => ({ prompt: q.prompt, choices: q.choices })),
    };
  }

  async submit(userId: string, id: string, answers: number[]) {
    const o = await this.mine(userId, id);
    const e = (await this.db.query('select started_at, submitted_at from olympiad_entries where olympiad_id=$1 and user_id=$2', [id, userId])).rows[0];
    if (!e) throw new ForbiddenException('Start the contest first');
    if (e.submitted_at) throw new ConflictException('You have already handed this in');
    const qs = o.questions as OlyQuestion[];
    // A small grace period for a slow connection, then late hand-ins score zero.
    const late = Date.now() > Math.min(+e.started_at + o.minutes * 60_000, +o.closes_at) + 30_000;
    let score = 0, max = 0;
    qs.forEach((q, i) => { const p = q.points ?? 1; max += p; if (!late && answers[i] === q.answer) score += p; });
    await this.db.query(`update olympiad_entries set submitted_at = now(), score = $3, max_score = $4, answers = $5 where olympiad_id=$1 and user_id=$2`, [id, userId, score, max, JSON.stringify(answers)]);
    return { score, maxScore: max, late, ...(await this.standing(id, score, max)) };
  }

  /** A band, never a rank: "top quarter" says how you did without putting anyone's name on a list. */
  private async standing(id: string, score: number, max: number) {
    const r = (await this.db.query(`select count(*)::int as n, count(*) filter (where score < $2)::int as below from olympiad_entries where olympiad_id=$1 and submitted_at is not null`, [id, score])).rows[0];
    if (r.n < 8) return { band: null as string | null, note: 'Bands appear once at least 8 people have finished.' };
    const pct = (r.below / r.n) * 100;
    const band = score === max ? 'Perfect score' : pct >= 75 ? 'Top quarter' : pct >= 50 ? 'Top half' : pct >= 25 ? 'Middle' : 'Keep going';
    return { band, note: null as string | null };
  }

  /** Adults only: names shown only for people who chose to be shown. */
  async leaderboard(userId: string, id: string) {
    const o = await this.mine(userId, id);
    if (o.division !== 'adult') throw new ForbiddenException('Only adult contests have a named leaderboard');
    return (await this.db.query(
      `select u.display_name as name, e.score, e.max_score as "maxScore" from olympiad_entries e join users u on u.id = e.user_id
        join notify_prefs p on p.user_id = u.id and p.leaderboard where e.olympiad_id = $1 and e.submitted_at is not null order by e.score desc, e.submitted_at limit 20`, [id])).rows;
  }

  private async mine(userId: string, id: string) {
    const o = (await this.db.query('select * from olympiads where id = $1 and published', [id])).rows[0];
    if (!o) throw new NotFoundException();
    const band = await this.band(userId);
    const role = (await this.db.query('select role from users where id = $1', [userId])).rows[0]?.role;
    const mine = role === 'student' ? band : 'adult';
    if (mine !== o.division) throw new ForbiddenException('This contest is for a different age group');
    return o;
  }
}
