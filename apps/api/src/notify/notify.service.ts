import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as webpush from 'web-push';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { GamificationService } from '../gamification/gamification.service';
import { ContentService } from '../content/content.service';
import { PathService } from '../path/path.service';
import { OutboxService } from '../connect/outbox.service';
import { firstName } from '../grow/common';
import { inQuietHours, nudgesFor } from './notify.logic';
import { firstWeek } from './first-week.logic';

const SWEEP_MS = 15 * 60_000;

/** In-app notifications, phone (web push) delivery, and the gentle learning nudges. */
@Injectable()
export class NotifyService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(NotifyService.name);
  private timer?: NodeJS.Timeout;
  readonly pushReady: boolean;

  constructor(
    private readonly db: DatabaseService,
    private readonly game: GamificationService,
    private readonly content: ContentService,
    private readonly path: PathService,
    private readonly outbox: OutboxService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.pushReady = !!(cfg.vapidPublicKey && cfg.vapidPrivateKey);
    if (this.pushReady) webpush.setVapidDetails(cfg.vapidSubject, cfg.vapidPublicKey!, cfg.vapidPrivateKey!);
  }

  onModuleInit() {
    if (!this.cfg.nudgesEnabled) return;
    this.timer = setInterval(() => void this.sweepAll().catch((e) => this.log.warn(`Nudge sweep failed: ${(e as Error).message}`)), SWEEP_MS);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  config() { return { push: this.pushReady, publicKey: this.cfg.vapidPublicKey }; }

  async subscribe(userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
    await this.db.query(
      `insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1,$2,$3,$4)
       on conflict (endpoint) do update set user_id = $1, p256dh = $3, auth = $4`, [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth]);
    return { ok: true };
  }
  async unsubscribe(userId: string, endpoint: string) {
    await this.db.query('delete from push_subscriptions where user_id = $1 and endpoint = $2', [userId, endpoint]);
    return { ok: true };
  }

  async prefs(userId: string) {
    const r = (await this.db.query(`select nudges, push, daily_cap as "dailyCap", quiet_start as "quietStart", quiet_end as "quietEnd", tz_offset_min as "tzOffsetMin", email, sms, phone, leaderboard from notify_prefs where user_id = $1`, [userId])).rows[0];
    return r ?? { nudges: true, push: true, dailyCap: 3, quietStart: 20, quietEnd: 7, tzOffsetMin: 0, email: true, sms: false, phone: null, leaderboard: false };
  }
  async setPrefs(userId: string, p: { nudges: boolean; push: boolean; dailyCap: number; quietStart: number; quietEnd: number; tzOffsetMin: number; email?: boolean; sms?: boolean; phone?: string | null; leaderboard?: boolean }) {
    await this.db.query(
      `insert into notify_prefs (user_id, nudges, push, daily_cap, quiet_start, quiet_end, tz_offset_min, email, sms, phone, leaderboard) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       on conflict (user_id) do update set nudges=$2, push=$3, daily_cap=$4, quiet_start=$5, quiet_end=$6, tz_offset_min=$7, email=$8, sms=$9, phone=$10, leaderboard=$11`,
      [userId, p.nudges, p.push, p.dailyCap, p.quietStart, p.quietEnd, p.tzOffsetMin, p.email ?? true, p.sms ?? false, p.phone ?? null, p.leaderboard ?? false]);
    return this.prefs(userId);
  }
  /** A child may turn phone alerts off or on and set their own timezone. Frequency and quiet hours stay with the parent. */
  async prefsForStudentSelf(userId: string, d: { push: boolean; tzOffsetMin: number } & Record<string, any>) {
    const cur = await this.prefs(userId);
    const adult = (await this.db.query('select age_band from users where id = $1', [userId])).rows[0]?.age_band === 'adult';
    if (adult) return this.setPrefs(userId, d as any); // an adult learner controls everything about their own reminders
    return this.setPrefs(userId, { ...cur, push: d.push, tzOffsetMin: d.tzOffsetMin });
  }
  /** A parent controls a child's settings. */
  async childPrefsAllowed(parentId: string, childId: string) {
    return !!(await this.db.query('select 1 from parent_students where parent_id = $1 and student_id = $2', [parentId, childId])).rowCount;
  }

  /** Store an in-app notification once (by dedupe key) and, if allowed right now, push it to the person's phone. */
  async deliver(userId: string, n: { kind: string; title: string; body: string; dedupe: string; url?: string }, opts: { push: boolean; channels?: boolean }) {
    const ins = await this.db.query<{ id: string }>(
      `insert into notifications (user_id, kind, title, body, dedupe, url) values ($1,$2,$3,$4,$5,$6)
       on conflict (user_id, dedupe) where dedupe is not null do nothing returning id`, [userId, n.kind, n.title, n.body, n.dedupe, n.url ?? '/learn']);
    if (!ins.rowCount) return false;
    if (opts.push && this.pushReady) await this.push(userId, ins.rows[0].id, n);
    if (opts.channels && n.kind.startsWith('nudge')) {
      // Adults and parents who chose email or text get at most one of each per day. The outbox refuses children.
      const day = new Date().toISOString().slice(0, 10);
      const text = `${n.body}\n\nOpen desloop: ${this.cfg.connect.webUrl}${n.url ?? '/learn'}\nTo stop these, turn off Email in Settings > Reminders.`;
      await this.outbox.enqueue(userId, 'email', n.title, text, `email:${day}`).catch(() => undefined);
      await this.outbox.enqueue(userId, 'sms', n.title, `${n.title} ${n.body}`.slice(0, 280), `sms:${day}`).catch(() => undefined);
    }
    return true;
  }

  private async push(userId: string, id: string, n: { title: string; body: string; url?: string; kind: string }) {
    const subs = (await this.db.query<{ id: string; endpoint: string; p256dh: string; auth: string }>('select id, endpoint, p256dh, auth from push_subscriptions where user_id = $1', [userId])).rows;
    if (!subs.length) return;
    const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url ?? '/learn', tag: n.kind, id });
    for (const s of subs) {
      try {
        // The phone's push service holds the message (up to a day) and delivers it when the device is back online.
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86_400, urgency: 'low' });
        await this.db.query('update push_subscriptions set last_ok_at = now() where id = $1', [s.id]);
        await this.db.query('update notifications set pushed_at = now() where id = $1', [id]);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await this.db.query('delete from push_subscriptions where id = $1', [s.id]); // the phone is gone
        else this.log.warn(`Push failed (${code ?? 'error'})`);
      }
    }
  }

  /** The first-week checklist for a learner. */
  async firstWeekState(userId: string) {
    const r = (await this.db.query<{ band: string | null; age_days: number; lessons: number; days: number; projects: number; push: number; share: boolean }>(
      `select u.age_band as band, floor(extract(epoch from now() - u.created_at) / 86400)::int as age_days,
         (select count(*)::int from lesson_progress where student_id = u.id and completed and not deleted) as lessons,
         (select count(distinct d)::int from (select (updated_at at time zone 'UTC')::date d from lesson_progress where student_id = u.id and not deleted union select (attempted_at at time zone 'UTC')::date from quiz_attempts where student_id = u.id) x) as days,
         (select count(*)::int from showcase_projects where user_id = u.id) as projects,
         (select count(*)::int from push_subscriptions where user_id = u.id) as push,
         coalesce((select enabled from project_shares where user_id = u.id), false) as share
       from users u where u.id = $1`, [userId])).rows[0];
    return firstWeek({ adult: r.band === 'adult', ageDays: r.age_days, lessonsDone: r.lessons, learnDays: r.days, projects: r.projects, remindersOn: r.push > 0, shareOn: r.share });
  }

  /** Works out today's nudges for one learner and delivers up to their daily cap. Safe to call as often as you like. */
  async sweepLearner(userId: string, now = new Date()): Promise<number> {
    const u = (await this.db.query<{ display_name: string; role: string; age_band: string | null; created_at: string }>('select display_name, role, age_band, created_at::text as created_at from users where id = $1 and status = $2', [userId, 'active'])).rows[0];
    if (!u || u.role !== 'student') return 0;
    const prefs = await this.prefs(userId);
    if (!prefs.nudges || prefs.dailyCap === 0) return 0;
    const local = new Date(now.getTime() + prefs.tzOffsetMin * 60_000);
    const today = local.toISOString().slice(0, 10);
    const ach = await this.game.achievements(userId, local);
    const cat = await this.content.catalog(userId);
    const lastDay = (await this.db.query<{ d: string | null }>(`select to_char(max(day), 'YYYY-MM-DD') as d from (select (updated_at at time zone 'UTC')::date as day from lesson_progress where student_id = $1 union select (attempted_at at time zone 'UTC')::date from quiz_attempts where student_id = $1) x`, [userId])).rows[0].d;
    const week = (await this.db.query<{ n: number }>(`select count(*)::int as n from lesson_progress where student_id = $1 and completed and not deleted and updated_at > now() - interval '7 days'`, [userId])).rows[0].n;
    const done = new Set((await this.db.query<{ lesson_id: string }>(`select lesson_id from lesson_progress where student_id = $1 and completed and not deleted`, [userId])).rows.map((r) => r.lesson_id));
    const next = cat.lessons.find((l) => !done.has(l.id) && !l.locked);
    const lockedNext = cat.lessons.find((l) => !done.has(l.id) && l.locked === 'payment_required');
    let build: string | null = null;
    if (next) build = (await this.content.lesson(next.id).catch(() => null))?.lesson.realLife.youCouldBuild ?? null;
    const fw = await this.firstWeekState(userId);
    const ageDays = Math.floor((now.getTime() - Date.parse(u.created_at)) / 86_400_000);
    const nudges = nudgesFor({
      name: firstName(u.display_name), adult: u.age_band === 'adult', streak: ach.streak.current,
      learnedToday: lastDay === today, daysSinceLast: lastDay ? Math.floor((Date.parse(today) - Date.parse(lastDay)) / 86_400_000) : null,
      doneThisWeek: week, nextTitle: next?.title ?? null, build, localHour: local.getUTCHours(),
      locked: !next && lockedNext ? 'payment_required' : null,
      firstWeekNext: fw.active && fw.next && fw.next.key !== 'lesson' && ageDays <= 7 ? { title: fw.next.title, hint: fw.next.hint } : null,
    });
    const sentToday = (await this.db.query<{ n: number }>(`select count(*)::int as n from notifications where user_id = $1 and kind like 'nudge-%' and dedupe like $2`, [userId, `nudge:%:${today}`])).rows[0].n;
    let room = prefs.dailyCap - sentToday;
    const quiet = inQuietHours(local.getUTCHours(), prefs.quietStart, prefs.quietEnd);
    let sent = 0;
    for (const n of nudges) {
      if (room <= 0) break;
      // In quiet hours nothing is pushed to the phone, and nothing new is created either; it waits for the morning.
      if (quiet) break;
      const ok = await this.deliver(userId, { kind: `nudge-${n.kind}`, title: n.title, body: n.body, dedupe: `nudge:${n.kind}:${today}` }, { push: prefs.push, channels: true });
      if (ok) { sent++; room--; }
    }
    return sent;
  }

  /** Every 15 minutes. One instance at a time (a database lock), so several servers never send twice. */
  async sweepAll() {
    await this.db.tx(async (c) => {
      const got = (await c.query<{ ok: boolean }>('select pg_try_advisory_xact_lock(727001) as ok')).rows[0].ok;
      if (!got) return;
      const ids = (await c.query<{ id: string }>(`select id from users where role = 'student' and status = 'active' and (last_login_at is null or last_login_at > now() - interval '60 days') limit 5000`)).rows;
      for (const r of ids) await this.sweepLearner(r.id).catch(() => undefined);
    });
  }
}
