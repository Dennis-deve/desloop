import { BadGatewayException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { randomInt } from 'node:crypto';
import { NotifyService } from '../notify/notify.service';
import { ContentService } from '../content/content.service';
import { DatabaseService } from '../db/database.service';
import { firstName } from '../grow/common';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const isoWeek = (d = new Date()) => {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t.getTime() - y.getTime()) / 86_400_000 + 1) / 7)).padStart(2, '0')}`;
};

@Injectable()
export class InsightsService {
  constructor(private readonly db: DatabaseService, private readonly content: ContentService, private readonly notify: NotifyService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}
  /** Replaceable in tests. */
  fetcher: typeof fetch = (...a) => fetch(...a);

  // ---------------- Certificates ----------------
  /** A track is earned when every lesson in it is complete. Issued once, checked with a public code. */
  async issueFor(studentId: string): Promise<string[]> {
    const cat = await this.content.catalog();
    const done = new Set((await this.db.query<{ lesson_id: string }>('select lesson_id from lesson_progress where student_id = $1 and completed and not deleted', [studentId])).rows.map((r) => r.lesson_id));
    const byTrack = new Map<string, string[]>();
    for (const l of cat.lessons) byTrack.set(l.track, [...(byTrack.get(l.track) ?? []), l.id]);
    const earned: string[] = [];
    for (const [track, ids] of byTrack) {
      if (!ids.every((id) => done.has(id))) continue;
      for (let i = 0; i < 5; i++) {
        const code = Array.from({ length: 10 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
        try {
          const r = await this.db.query('insert into certificates (student_id, track, code) values ($1, $2, $3) on conflict (student_id, track) do nothing returning track', [studentId, track, code]);
          if (r.rowCount) earned.push(track);
          break;
        } catch (e: any) { if (e.code !== '23505') throw e; }
      }
    }
    return earned;
  }

  async certificates(studentId: string) {
    await this.issueFor(studentId);
    const { rows } = await this.db.query(`select c.track, c.code, c.issued_at as "issuedAt", u.display_name as "holder" from certificates c join users u on u.id = c.student_id where c.student_id = $1 order by c.issued_at`, [studentId]);
    return { certificates: rows };
  }

  /** Public. Shows a first name, the track and the date: enough to prove it is real, little enough to protect a child. */
  async verify(code: string) {
    const r = (await this.db.query(`select c.track, c.issued_at as "issuedAt", u.display_name from certificates c join users u on u.id = c.student_id where c.code = $1`, [code.toUpperCase()])).rows[0];
    if (!r) throw new NotFoundException('No certificate with that code');
    return { valid: true, holder: firstName(r.display_name), track: r.track, issuedAt: r.issuedAt, issuer: 'desloop Academy by Destech Solutions' };
  }

  // ---------------- Parent notifications and weekly report ----------------
  private async note(userId: string, kind: string, title: string, body: string, dedupe: string) {
    await this.db.query('insert into notifications (user_id, kind, title, body, dedupe) values ($1, $2, $3, $4, $5) on conflict (user_id, dedupe) where dedupe is not null do nothing', [userId, kind, title, body, dedupe]);
  }

  async weekly(parentId: string, childId: string) {
    const link = await this.db.query('select u.display_name from parent_students ps join users u on u.id = ps.student_id where ps.parent_id = $1 and ps.student_id = $2', [parentId, childId]);
    if (!link.rowCount) throw new NotFoundException();
    const name = firstName(link.rows[0].display_name);
    const cat = await this.content.catalog();
    const titles = new Map(cat.lessons.map((l) => [l.id, l.title]));
    const done = (await this.db.query<{ lesson_id: string }>(`select lesson_id from lesson_progress where student_id = $1 and completed and not deleted and updated_at > now() - interval '7 days'`, [childId])).rows.map((r) => titles.get(r.lesson_id) ?? r.lesson_id);
    const q = (await this.db.query<{ n: number; avg: number | null }>(`select count(*)::int as n, round(avg(score))::int as avg from quiz_attempts where student_id = $1 and not deleted and created_at > now() - interval '7 days'`, [childId])).rows[0];
    const projects = (await this.db.query<{ n: number }>(`select count(*)::int as n from projects where student_id = $1 and not deleted and conflict_of is null and updated_at > now() - interval '7 days'`, [childId])).rows[0].n;
    const days = (await this.db.query<{ n: number }>(`select count(distinct d)::int as n from (select updated_at::date as d from lesson_progress where student_id = $1 and updated_at > now() - interval '7 days' union select created_at::date from quiz_attempts where student_id = $1 and created_at > now() - interval '7 days') x`, [childId])).rows[0].n;
    const next = cat.lessons.map((l) => l.title).find((t) => !done.includes(t));
    const summary = done.length
      ? `${name} finished ${done.length} lesson${done.length === 1 ? '' : 's'} this week: ${done.join(', ')}.`
      : `${name} did not finish a lesson this week.`;
    const tip = days >= 4 ? `${name} learned on ${days} different days. Great habit.` : days > 0 ? `${name} learned on ${days} day${days === 1 ? '' : 's'}. A short session most days works better than one long one.` : `A 10-minute session together could help ${name} get started again.`;
    return { week: isoWeek(), child: name, lessonsCompleted: done, quizAttempts: q.n, quizAverage: q.avg, projectsTouched: projects, daysActive: days, summary, tip, suggestion: next ? `Next up: ${next}.` : 'All lessons are done. Time for a project!' };
  }

  /** Runs when a parent opens their notifications, so no scheduler is needed. It only adds what is missing. */
  async sweepParent(parentId: string) {
    const kids = (await this.db.query<{ id: string; display_name: string }>('select u.id, u.display_name from parent_students ps join users u on u.id = ps.student_id where ps.parent_id = $1 and u.status = $2', [parentId, 'active'])).rows;
    if (!kids.length) return;
    const titles = new Map((await this.content.catalog()).lessons.map((l) => [l.id, l.title]));
    for (const k of kids) {
      const name = firstName(k.display_name);
      for (const t of await this.issueFor(k.id)) await this.note(parentId, 'certificate', `${name} earned a certificate`, `${name} finished every ${t.toUpperCase()} lesson and earned a certificate.`, `cert:${k.id}:${t}`);
      const rows = (await this.db.query<{ lesson_id: string }>(`select lesson_id from lesson_progress where student_id = $1 and completed and not deleted and updated_at > now() - interval '30 days'`, [k.id])).rows;
      for (const r of rows) await this.note(parentId, 'milestone', `${name} finished a lesson`, `${name} completed ${titles.get(r.lesson_id) ?? 'a lesson'}.`, `lesson:${k.id}:${r.lesson_id}`);
      const w = await this.weekly(parentId, k.id);
      await this.note(parentId, 'weekly', `${name}'s week`, `${w.summary} ${w.tip} ${w.suggestion}`, `week:${k.id}:${w.week}`);
    }
  }

  async notifications(userId: string, role: string) {
    if (role === 'parent') await this.sweepParent(userId);
    if (role === 'student') await this.notify.sweepLearner(userId).catch(() => undefined); // opening the app also brings today's nudges up to date
    const { rows } = await this.db.query('select id, kind, title, body, read_at as "readAt", created_at as "createdAt" from notifications where user_id = $1 order by created_at desc limit 50', [userId]);
    return { unread: rows.filter((r: any) => !r.readAt).length, notifications: rows };
  }

  async markRead(userId: string, id: string) {
    const r = await this.db.query('update notifications set read_at = coalesce(read_at, now()) where id = $1 and user_id = $2', [id, userId]);
    if (!r.rowCount) throw new NotFoundException();
    return { read: true };
  }

  // ---------------- Founder dashboard ----------------
  async founder() {
    const one = async <T>(sql: string): Promise<T> => (await this.db.query(sql)).rows[0] as T;
    const users = (await this.db.query(`select role, count(*)::int as n from users where status = 'active' group by role`)).rows;
    const active = await one<{ dau: number; wau: number; mau: number }>(
      `select count(*) filter (where last_login_at > now() - interval '1 day')::int as dau, count(*) filter (where last_login_at > now() - interval '7 days')::int as wau, count(*) filter (where last_login_at > now() - interval '30 days')::int as mau from users where status = 'active'`);
    const revenue = (await this.db.query(`select currency, sum(amount_minor)::int as "minor", count(*)::int as payments from payments where status = 'succeeded' and paid_at > now() - interval '30 days' group by currency`)).rows;
    const subs = await one<{ active: number }>(`select count(*)::int as active from subscriptions where current_period_end > now()`);
    const schools = await one<{ n: number }>('select count(*)::int as n from schools');
    const total = (await this.content.catalog()).lessons.length;
    const learn = await one<{ learners: number; completed: number; started: number }>(`select count(distinct student_id)::int as learners, count(*) filter (where completed)::int as completed, count(*)::int as started from lesson_progress where not deleted`);
    const certs = await one<{ n: number }>('select count(*)::int as n from certificates');
    const cases = (await this.db.query(`select risk, count(*)::int as n from safeguarding_cases where status <> 'closed' group by risk`)).rows;
    const ref = await one<{ referrers: number; payable: number }>(`select (select count(*)::int from referral_codes) as referrers, coalesce((select sum(amount_minor) from referral_commissions where status = 'pending' and available_at <= now()), 0)::int as payable`);
    return {
      generatedAt: new Date().toISOString(),
      users: Object.fromEntries(users.map((u: any) => [u.role, u.n])),
      active, revenueLast30Days: revenue, paidFamilies: subs.active, schools: schools.n,
      learning: { learners: learn.learners, lessonsCompleted: learn.completed, lessonsInCatalog: total, completionRate: learn.started ? Math.round((learn.completed / learn.started) * 100) : 0, certificates: certs.n },
      openSafeguardingCases: Object.fromEntries(cases.map((c: any) => [c.risk, c.n])),
      referrals: ref,
    };
  }

  /** The Chief of Staff agent: the founder numbers (counts only, no personal data) turned into a short plain-words brief. */
  async brief() {
    if (!this.cfg.aiServiceUrl) throw new ServiceUnavailableException('The AI service is not configured');
    const metrics = await this.founder();
    let res: Response;
    try {
      res = await this.fetcher(`${this.cfg.aiServiceUrl}/studio/brief`, { method: 'POST', headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) }, body: JSON.stringify({ metrics }), signal: AbortSignal.timeout(60_000) });
    } catch { throw new ServiceUnavailableException('The AI service could not be reached'); }
    if (res.status === 503) throw new ServiceUnavailableException('No AI model is available right now');
    if (!res.ok) throw new BadGatewayException('The AI did not produce a brief');
    const j = (await res.json()) as { text: string; source: string; warnings: string[] };
    return { text: j.text, warnings: j.warnings ?? [], generatedAt: metrics.generatedAt, metrics };
  }
}
