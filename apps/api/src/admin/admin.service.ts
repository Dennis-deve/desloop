import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { LOAD_MONITOR } from '../common/availability';
import type { LoadMonitor } from '../common/load-shed';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { csvCell } from '../waitlist/waitlist.service';
import type { AnnouncementInput } from './admin.schemas';

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const AUD_SQL: Record<string, string> = {
  all: 'true', parents: `role = 'parent'`, teachers: `role = 'teacher'`, school_admins: `role = 'school_admin'`,
  children: `(role = 'student' and age_band in ('7-12','13-17'))`, adults: `(role = 'student' and age_band = 'adult')`,
};

/** Everything the platform admin needs to look after people: find them, pause them, give access, read the audit trail, post notices, check health. */
@Injectable()
export class AdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(LOAD_MONITOR) private readonly load: LoadMonitor,
  ) {}

  // ---------- people ----------
  async users(f: { q?: string; role?: string; status?: string; limit?: number; offset?: number }) {
    const where: string[] = []; const p: unknown[] = [];
    if (f.q?.trim()) { p.push(like(f.q.trim().slice(0, 80))); where.push(`(u.email ilike $${p.length} or u.username ilike $${p.length} or u.display_name ilike $${p.length})`); }
    if (f.role) { p.push(f.role); where.push(`u.role = $${p.length}`); }
    if (f.status) { p.push(f.status); where.push(`u.status = $${p.length}`); }
    const limit = Math.min(Math.max(Number(f.limit) || 25, 1), 100); const offset = Math.max(Number(f.offset) || 0, 0);
    const base = `from users u ${where.length ? 'where ' + where.join(' and ') : ''}`;
    const total = (await this.db.query(`select count(*)::int n ${base}`, p)).rows[0].n;
    const { rows } = await this.db.query(
      `select u.id, u.role, u.email, u.username, u.display_name as "displayName", u.age_band as "ageBand", u.status, u.last_login_at as "lastLoginAt", u.created_at as "createdAt", u.locked_until as "lockedUntil",
              exists (select 1 from subscriptions s where s.parent_id = u.id and s.current_period_end > now()) as "hasAccess"
       ${base} order by u.created_at desc limit ${limit} offset ${offset}`, p);
    return { total, users: rows };
  }

  async user(id: string) {
    const u = (await this.db.query(
      `select id, role, email, username, display_name as "displayName", age_band as "ageBand", status, failed_logins as "failedLogins", locked_until as "lockedUntil",
              last_login_at as "lastLoginAt", created_at as "createdAt", created_by as "createdBy" from users where id = $1`, [id])).rows[0];
    if (!u) throw new NotFoundException('No such user');
    const parents = (await this.db.query(`select u.id, u.display_name as "displayName", u.email from parent_students ps join users u on u.id = ps.parent_id where ps.student_id = $1`, [id])).rows;
    const children = (await this.db.query(`select u.id, u.display_name as "displayName", u.username, u.status from parent_students ps join users u on u.id = ps.student_id where ps.parent_id = $1 order by u.display_name`, [id])).rows;
    const sub = (await this.db.query(`select plan_id as "planId", current_period_end as "currentPeriodEnd", current_period_end > now() as active from subscriptions where parent_id = $1`, [id])).rows[0] ?? null;
    const mfa = (await this.db.query(`select enabled from user_mfa where user_id = $1`, [id])).rows[0];
    const sessions = (await this.db.query(`select count(*)::int n from refresh_tokens where user_id = $1 and revoked_at is null and expires_at > now()`, [id])).rows[0].n;
    const recent = (await this.db.query(`select at, actor_id as "actorId", action, entity, entity_id as "entityId", meta from audit_log where actor_id = $1 or entity_id = $1::text order by at desc limit 15`, [id])).rows;
    return { ...u, parents, children, subscription: sub, mfaEnabled: !!mfa?.enabled, activeSessions: sessions, recentActivity: recent };
  }

  private async target(id: string, actorId: string, action: string) {
    const t = (await this.db.query<{ id: string; role: string; status: string; age_band: string | null }>('select id, role, status, age_band from users where id = $1', [id])).rows[0];
    if (!t) throw new NotFoundException('No such user');
    if (id === actorId) throw new ForbiddenException('You cannot do this to your own account');
    if (t.role === 'platform_admin' && action !== 'signout') throw new ForbiddenException('Admin accounts are changed in the database, not here');
    return t;
  }

  async setStatus(id: string, actorId: string, to: 'active' | 'disabled', reason: string | undefined, ip?: string) {
    await this.target(id, actorId, to);
    await this.db.tx(async (q) => {
      await q.query(`update users set status = $2, failed_logins = 0, locked_until = null, updated_at = now() where id = $1`, [id, to]);
      if (to === 'disabled') await q.query(`update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null`, [id]);
      await this.audit.log({ actorId, action: to === 'disabled' ? 'admin.user.disable' : 'admin.user.enable', entity: 'user', entityId: id, ip, meta: { reason: reason ?? null } }, q);
    });
    return { ok: true, status: to };
  }

  async signOutEverywhere(id: string, actorId: string, ip?: string) {
    await this.target(id, actorId, 'signout');
    return this.db.tx(async (q) => {
      const r = await q.query(`update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null`, [id]);
      await this.audit.log({ actorId, action: 'admin.user.signout', entity: 'user', entityId: id, ip, meta: { sessions: r.rowCount } }, q);
      return { ok: true, sessionsEnded: r.rowCount ?? 0 };
    });
  }

  async unlock(id: string, actorId: string, ip?: string) {
    await this.target(id, actorId, 'unlock');
    await this.db.tx(async (q) => {
      await q.query(`update users set failed_logins = 0, locked_until = null where id = $1`, [id]);
      await this.audit.log({ actorId, action: 'admin.user.unlock', entity: 'user', entityId: id, ip }, q);
    });
    return { ok: true };
  }

  /** Free access for a parent or an adult learner (a gift, a pilot school family, a scholarship). Paid subscriptions keep their own plan. */
  async grantAccess(id: string, actorId: string, days: number, reason: string, ip?: string) {
    const t = await this.target(id, actorId, 'grant');
    if (!(t.role === 'parent' || (t.role === 'student' && t.age_band === 'adult'))) throw new BadRequestException('Free access goes to a parent or an adult learner. A child is covered by their parent.');
    return this.db.tx(async (q) => {
      const r = await q.query(
        `insert into subscriptions (parent_id, plan_id, current_period_end) values ($1, 'complimentary', now() + make_interval(days => $2))
         on conflict (parent_id) do update set
           plan_id = case when subscriptions.current_period_end > now() then subscriptions.plan_id else 'complimentary' end,
           current_period_end = greatest(subscriptions.current_period_end, now()) + make_interval(days => $2), updated_at = now()
         returning plan_id as "planId", current_period_end as "currentPeriodEnd"`, [id, days]);
      await this.audit.log({ actorId, action: 'admin.access.grant', entity: 'user', entityId: id, ip, meta: { days, reason } }, q);
      return r.rows[0];
    });
  }

  async revokeAccess(id: string, actorId: string, reason: string, ip?: string) {
    await this.target(id, actorId, 'revoke');
    return this.db.tx(async (q) => {
      const cur = (await q.query<{ plan_id: string }>('select plan_id from subscriptions where parent_id = $1 for update', [id])).rows[0];
      if (!cur) throw new NotFoundException('This person has no subscription');
      if (cur.plan_id !== 'complimentary') throw new ConflictException('This is a paid subscription. Cancel or refund it in Paystack, not here.');
      await q.query(`update subscriptions set current_period_end = now(), updated_at = now() where parent_id = $1`, [id]);
      await this.audit.log({ actorId, action: 'admin.access.revoke', entity: 'user', entityId: id, ip, meta: { reason } }, q);
      return { ok: true };
    });
  }

  // ---------- audit trail ----------
  private auditWhere(f: { actor?: string; action?: string; entity?: string; entityId?: string; from?: string; to?: string }) {
    const where: string[] = []; const p: unknown[] = [];
    const uuid = /^[0-9a-f-]{36}$/i;
    if (f.actor && uuid.test(f.actor)) { p.push(f.actor); where.push(`a.actor_id = $${p.length}`); }
    if (f.action) { p.push(like(f.action.slice(0, 60))); where.push(`a.action ilike $${p.length}`); }
    if (f.entity) { p.push(f.entity.slice(0, 40)); where.push(`a.entity = $${p.length}`); }
    if (f.entityId) { p.push(f.entityId.slice(0, 80)); where.push(`a.entity_id = $${p.length}`); }
    if (f.from && !isNaN(Date.parse(f.from))) { p.push(new Date(f.from)); where.push(`a.at >= $${p.length}`); }
    if (f.to && !isNaN(Date.parse(f.to))) { p.push(new Date(f.to)); where.push(`a.at <= $${p.length}`); }
    return { sql: where.length ? 'where ' + where.join(' and ') : '', p };
  }

  async auditTrail(f: { actor?: string; action?: string; entity?: string; entityId?: string; from?: string; to?: string; limit?: number; offset?: number }) {
    const { sql, p } = this.auditWhere(f);
    const limit = Math.min(Math.max(Number(f.limit) || 50, 1), 200); const offset = Math.max(Number(f.offset) || 0, 0);
    const { rows } = await this.db.query(
      `select a.id::text, a.at, a.actor_id as "actorId", u.display_name as "actorName", a.action, a.entity, a.entity_id as "entityId", a.ip, a.meta
       from audit_log a left join users u on u.id = a.actor_id ${sql} order by a.at desc, a.id desc limit ${limit} offset ${offset}`, p);
    const total = (await this.db.query(`select count(*)::int n from audit_log a ${sql}`, p)).rows[0].n;
    return { total, entries: rows };
  }

  async auditCsv(f: Parameters<AdminService['auditWhere']>[0], actorId: string, ip?: string) {
    const { sql, p } = this.auditWhere(f);
    const { rows } = await this.db.query(`select a.at, a.actor_id, a.action, a.entity, a.entity_id, a.ip, a.meta from audit_log a ${sql} order by a.at desc, a.id desc limit 10000`, p);
    await this.audit.log({ actorId, action: 'admin.audit.export', ip, meta: { rows: rows.length } });
    const lines = [['time', 'actor', 'action', 'entity', 'entity_id', 'ip', 'details'].join(',')];
    for (const r of rows) lines.push([new Date(r.at).toISOString(), r.actor_id, r.action, r.entity, r.entity_id, r.ip, JSON.stringify(r.meta)].map(csvCell).join(','));
    return lines.join('\r\n');
  }

  // ---------- announcements ----------
  listAnnouncements() {
    return this.db.query(`select id, title, body, level, audience, starts_at as "startsAt", ends_at as "endsAt", active, created_at as "createdAt",
      (active and starts_at <= now() and (ends_at is null or ends_at > now())) as "live" from announcements order by created_at desc limit 100`).then((r) => r.rows);
  }

  async createAnnouncement(d: AnnouncementInput, actorId: string, ip?: string) {
    if (d.endsAt && new Date(d.endsAt) <= new Date(d.startsAt ?? Date.now())) throw new BadRequestException('The end must be after the start');
    return this.db.tx(async (q) => {
      const a = (await q.query(
        `insert into announcements (title, body, level, audience, starts_at, ends_at, active, created_by) values ($1,$2,$3,$4,coalesce($5::timestamptz, now()),$6,$7,$8) returning id`,
        [d.title, d.body, d.level, d.audience, d.startsAt ?? null, d.endsAt ?? null, d.active, actorId])).rows[0];
      let notified = 0;
      if (d.notify && d.active) {
        const r = await q.query(`insert into notifications (user_id, kind, title, body, dedupe) select id, 'announcement', $1, $2, 'announce:' || $3 from users where status = 'active' and ${AUD_SQL[d.audience]} on conflict do nothing`, [d.title, d.body || d.title, a.id]);
        notified = r.rowCount ?? 0;
      }
      await this.audit.log({ actorId, action: 'admin.announcement.create', entity: 'announcement', entityId: a.id, ip, meta: { level: d.level, audience: d.audience, notified } }, q);
      return { id: a.id, notified };
    });
  }

  async updateAnnouncement(id: string, d: Partial<AnnouncementInput>, actorId: string, ip?: string) {
    const r = await this.db.query(
      `update announcements set title = coalesce($2, title), body = coalesce($3, body), level = coalesce($4, level), audience = coalesce($5, audience),
         starts_at = coalesce($6::timestamptz, starts_at), ends_at = case when $7::boolean then $8::timestamptz else ends_at end, active = coalesce($9, active), updated_at = now() where id = $1 returning id`,
      [id, d.title ?? null, d.body ?? null, d.level ?? null, d.audience ?? null, d.startsAt ?? null, d.endsAt !== undefined, d.endsAt ?? null, d.active ?? null]);
    if (!r.rowCount) throw new NotFoundException('No such announcement');
    await this.audit.log({ actorId, action: 'admin.announcement.update', entity: 'announcement', entityId: id, ip, meta: { active: d.active ?? null } });
    return { ok: true };
  }

  /** What a person sees: live notices for everyone, plus those for their own group when signed in. */
  async live(user?: { id: string }) {
    let aud = `audience = 'all'`;
    if (user) {
      const u = (await this.db.query<{ role: string; age_band: string | null }>('select role, age_band from users where id = $1', [user.id])).rows[0];
      const groups = ['all']; if (u?.role === 'parent') groups.push('parents'); if (u?.role === 'teacher') groups.push('teachers'); if (u?.role === 'school_admin') groups.push('school_admins');
      if (u?.role === 'student') groups.push(u.age_band === 'adult' ? 'adults' : 'children');
      aud = `audience = any(ARRAY[${groups.map((g) => `'${g}'`).join(',')}])`;
    }
    const { rows } = await this.db.query(
      `select id, title, body, level, audience, ends_at as "endsAt" from announcements where active and starts_at <= now() and (ends_at is null or ends_at > now()) and ${aud} order by (level = 'maintenance') desc, created_at desc limit 5`);
    return { announcements: rows };
  }

  // ---------- health ----------
  async health() {
    const t0 = Date.now();
    await this.db.query('select 1');
    const dbMs = Date.now() - t0;
    const one = async (sql: string) => (await this.db.query(sql)).rows[0];
    const counts = await one(`select
      (select count(*)::int from users where status = 'disabled') as disabled,
      (select count(*)::int from users where locked_until > now()) as locked,
      (select count(*)::int from waitlist where status = 'new') as "newWaitlist",
      (select count(*)::int from lesson_drafts where status = 'in_review') as "draftsInReview",
      (select count(*)::int from safeguarding_cases where status <> 'closed') as "openSafeguarding",
      (select count(*)::int from audit_log where action = 'auth.login_failed' and at > now() - interval '24 hours') as "failedLogins24h",
      (select count(*)::int from refresh_tokens where revoked_at is null and expires_at > now()) as "activeSessions",
      (select pg_database_size(current_database()))::bigint as "dbBytes"`);
    let ai: { configured: boolean; reachable: boolean | null; ms: number | null } = { configured: !!this.cfg.aiServiceUrl, reachable: null, ms: null };
    if (this.cfg.aiServiceUrl) {
      const s = Date.now();
      try { const r = await fetch(`${this.cfg.aiServiceUrl}/health`, { signal: AbortSignal.timeout(3000) }); ai = { configured: true, reachable: r.ok, ms: Date.now() - s }; } catch { ai = { configured: true, reachable: false, ms: null }; }
    }
    const migrations = await this.db.query(`select count(*)::int n from information_schema.tables where table_schema = 'public'`).then((r) => r.rows[0].n).catch(() => null);
    return {
      checkedAt: new Date().toISOString(), uptimeSeconds: Math.round(process.uptime()), node: process.version,
      database: { ok: true, pingMs: dbMs, sizeMb: Math.round(Number(counts.dbBytes) / 1048576), tables: migrations },
      ai,
      load: { inflight: this.load.inflight, shed: this.load.shedCount, lagMs: Math.round(this.load.lagMs), draining: this.load.draining },
      attention: { disabledAccounts: counts.disabled, lockedAccounts: counts.locked, newWaitlist: counts.newWaitlist, draftsInReview: counts.draftsInReview, openSafeguarding: counts.openSafeguarding, failedLogins24h: counts.failedLogins24h },
      sessions: counts.activeSessions,
    };
  }
}
