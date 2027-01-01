import { BadRequestException, HttpException, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { AssistantsService } from '../assistants/assistants.service';
import { AuditService } from '../audit/audit.service';
import { LOAD_MONITOR } from '../common/availability';
import type { LoadMonitor } from '../common/load-shed';
import { APP_CONFIG, AppConfig } from '../config';
import { OutboxService } from '../connect/outbox.service';
import { DatabaseService } from '../db/database.service';
import { AiLimitsService } from '../governance/ai-limits.service';
import { KnowledgeSyncService } from '../mentor/knowledge-sync.service';
import { playbookFor } from './playbooks';
import { scrub } from './scrub';

export const watchSettingsSchema = z.object({ emailAlerts: z.boolean() }).strict();
export const snoozeSchema = z.object({ hours: z.number().int().min(1).max(24 * 30) }).strict();
export const askSchema = z.object({ question: z.string().trim().min(3).max(600) }).strict();

type Severity = 'critical' | 'warning' | 'info';
interface Fire { key: string; area: string; severity: Severity; title: string; evidence: Record<string, unknown> }
const SETTINGS_KEY = 'watch_settings';
const EVERY_MS = 5 * 60_000;

@Injectable()
export class WatchService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(WatchService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private prevShed: number | null = null;
  private snapshot: Record<string, unknown> = {};
  private lastRun: Date | null = null;

  constructor(
    private readonly db: DatabaseService, private readonly audit: AuditService, private readonly outbox: OutboxService,
    private readonly assist: AssistantsService, private readonly limits: AiLimitsService, private readonly sync: KnowledgeSyncService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig, @Inject(LOAD_MONITOR) private readonly load: LoadMonitor,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    setTimeout(() => void this.run().catch(() => undefined), 60_000).unref();
    this.timer = setInterval(() => void this.run().catch((e) => this.log.warn(`Watch run failed: ${(e as Error).message}`)), EVERY_MS);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  // ---------- settings ----------
  async settings() {
    const r = (await this.db.query<{ value: { emailAlerts?: boolean } }>('select value from platform_settings where key = $1', [SETTINGS_KEY])).rows[0];
    return { emailAlerts: r?.value?.emailAlerts ?? true };
  }
  async setSettings(adminId: string, s: { emailAlerts: boolean }, ip?: string) {
    await this.db.query(`insert into platform_settings (key, value, updated_by, updated_at) values ($1, $2, $3, now()) on conflict (key) do update set value = $2, updated_by = $3, updated_at = now()`, [SETTINGS_KEY, JSON.stringify(s), adminId]);
    await this.audit.log({ actorId: adminId, action: 'watch.settings', entity: 'platform_settings', ip, meta: s });
    return s;
  }

  // ---------- the checks ----------
  /** Each check is guarded, so one broken check never hides the others. */
  private async collect(): Promise<Fire[]> {
    const out: Fire[] = [];
    const add = (f: Fire) => out.push(f);
    const guard = async (name: string, fn: () => Promise<void>) => { try { await fn(); } catch (e) { this.log.warn(`Check ${name} failed: ${(e as Error).message}`); } };
    const one = async <T = any>(sql: string, p: unknown[] = []) => (await this.db.query(sql, p)).rows[0] as T;
    const prod = process.env.NODE_ENV === 'production';
    const snap: Record<string, unknown> = {};

    await guard('database', async () => {
      const t = Date.now(); await this.db.query('select 1'); const ms = Date.now() - t; snap.dbMs = ms;
      if (ms > 500) add({ key: 'db.slow', area: 'Database', severity: ms > 2000 ? 'critical' : 'warning', title: 'The database is slow to answer', evidence: { pingMs: ms } });
      const mb = Math.round(Number((await one<{ b: string }>('select pg_database_size(current_database()) as b')).b) / 1048576); snap.dbMb = mb;
      if (mb > 400) add({ key: 'db.size', area: 'Database', severity: mb > 480 ? 'critical' : 'warning', title: 'The database is nearly full', evidence: { mb } });
    });

    await guard('ai', async () => {
      if (!this.cfg.aiServiceUrl) { add({ key: 'ai.off', area: 'AI', severity: 'warning', title: 'The AI service is not connected', evidence: {} }); snap.aiOk = false; return; }
      const t = Date.now();
      try { const r = await fetch(`${this.cfg.aiServiceUrl}/health`, { signal: AbortSignal.timeout(8000) }); snap.aiOk = r.ok; snap.aiMs = Date.now() - t; if (!r.ok) throw new Error(`answered ${r.status}`); }
      catch (e) { snap.aiOk = false; add({ key: 'ai.down', area: 'AI', severity: 'critical', title: 'The AI service is not answering', evidence: { error: scrub((e as Error).message, 200) } }); return; }
      const st = this.sync.state;
      if (st.lastError && (!st.lastOkAt || (st.lastErrorAt && st.lastErrorAt > st.lastOkAt))) add({ key: 'ai.knowledge', area: 'AI', severity: 'warning', title: 'Lessons are not reaching the AI mentor', evidence: { error: scrub(st.lastError, 200), since: st.lastErrorAt } });
    });

    await guard('ai-budget', async () => {
      const r = await this.limits.report(1); snap.aiToday = r.today.calls;
      if (r.limits.killSwitch) add({ key: 'ai.paused', area: 'AI', severity: 'warning', title: 'All AI helpers are switched off', evidence: {} });
      if (r.today.percentOfGlobal >= 80) add({ key: 'ai.budget', area: 'AI', severity: r.today.percentOfGlobal >= 100 ? 'critical' : 'warning', title: r.today.percentOfGlobal >= 100 ? 'The daily AI limit is reached' : 'AI use is close to the daily limit', evidence: { percent: r.today.percentOfGlobal, calls: r.today.calls, cap: r.limits.globalDaily } });
    });

    await guard('messages', async () => {
      const st = this.outbox.status();
      const q = await one<{ email: number; sms: number; stuck: number; failed: number; fe: string | null }>(
        `select count(*) filter (where status = 'queued' and channel = 'email')::int as email, count(*) filter (where status = 'queued' and channel = 'sms')::int as sms,
                count(*) filter (where status = 'queued' and created_at < now() - interval '30 minutes')::int as stuck,
                count(*) filter (where status = 'failed' and created_at > now() - interval '24 hours')::int as failed,
                (select last_error from outbox where status = 'failed' and created_at > now() - interval '24 hours' and last_error is not null group by last_error order by count(*) desc limit 1) as fe
           from outbox`);
      snap.queued = q.email + q.sms; snap.failed24h = q.failed;
      if (!st.email && (prod || q.email > 0)) add({ key: 'email.off', area: 'Messages', severity: 'warning', title: 'Email sending is not set up', evidence: { waiting: q.email } });
      if (!st.sms && (prod || q.sms > 0)) add({ key: 'sms.off', area: 'Messages', severity: 'warning', title: 'Text messaging is not set up', evidence: { waiting: q.sms } });
      if (q.failed > 0) add({ key: 'outbox.failed', area: 'Messages', severity: q.failed >= 10 ? 'critical' : 'warning', title: 'Some messages could not be sent', evidence: { failed: q.failed, topError: scrub(q.fe, 160) } });
      if (q.stuck > 0 && (st.email || st.sms)) add({ key: 'outbox.stuck', area: 'Messages', severity: 'warning', title: 'Messages are waiting too long to send', evidence: { queued: q.stuck } });
    });

    await guard('errors', async () => {
      const rows = (await this.db.query(`select fingerprint, method, route, status, message, stack, occurrences, first_seen, last_seen from app_errors where last_seen > now() - interval '2 hours' order by last_seen desc limit 20`)).rows;
      snap.errors2h = rows.length;
      for (const e of rows) add({ key: `error:${e.fingerprint}`, area: 'Server errors', severity: e.occurrences >= 5 ? 'critical' : 'warning', title: `Error in ${e.method ?? ''} ${e.route ?? 'the app'}`.trim(), evidence: { method: e.method, route: e.route, message: e.message, stack: e.stack, occurrences: e.occurrences, firstSeen: e.first_seen, lastSeen: e.last_seen } });
    });

    await guard('sign-ins', async () => {
      const n = (await one<{ n: number }>(`select count(*)::int n from audit_log where action = 'auth.login_failed' and at > now() - interval '1 hour'`)).n; snap.failedLogins1h = n;
      if (n >= 30) add({ key: 'auth.attack', area: 'Security', severity: n >= 100 ? 'critical' : 'warning', title: 'Many failed sign-in attempts', evidence: { failed: n } });
    });

    await guard('load', async () => {
      const shed = this.load.shedCount; const delta = this.prevShed === null ? 0 : Math.max(0, shed - this.prevShed); this.prevShed = shed;
      snap.shedDelta = delta; snap.lagMs = Math.round(this.load.lagMs);
      if (delta > 0) add({ key: 'load.shed', area: 'Performance', severity: 'warning', title: 'The server turned requests away because it was busy', evidence: { shed: delta, lagMs: Math.round(this.load.lagMs), inflight: this.load.inflight } });
      const mb = Math.round(process.memoryUsage().rss / 1048576); snap.rssMb = mb;
      if (mb > 450) add({ key: 'memory.high', area: 'Performance', severity: mb > 490 ? 'critical' : 'warning', title: 'The API is using a lot of memory', evidence: { mb } });
    });

    await guard('people', async () => {
      const sg = await one<{ n: number; oldest: number | null }>(
        `select count(*)::int n, extract(epoch from now() - min(created_at)) / 3600 as oldest from safeguarding_cases
          where status in ('open','escalated') and ((risk in ('high','critical') and created_at < now() - interval '2 hours') or created_at < now() - interval '24 hours')`);
      if (sg.n > 0) add({ key: 'safeguarding.overdue', area: 'Safety', severity: 'critical', title: 'Child-safety cases are waiting for review', evidence: { count: sg.n, oldestHours: Math.round(Number(sg.oldest ?? 0)) } });
      const sc = (await one<{ n: number }>(`select count(*)::int n from schools where status = 'pending' and created_at < now() - interval '3 days'`)).n;
      if (sc > 0) add({ key: 'schools.waiting', area: 'Schools', severity: 'info', title: 'Schools are waiting for approval', evidence: { count: sc } });
      const dr = (await one<{ n: number }>(`select count(*)::int n from deletion_requests where status = 'pending' and requested_at < now() - interval '5 days'`)).n;
      if (dr > 0) add({ key: 'deletions.overdue', area: 'Privacy', severity: 'warning', title: 'Data-deletion requests are waiting', evidence: { count: dr } });
    });

    await guard('config', async () => {
      if (!prod) return;
      if (!this.cfg.staffRequireMfa) add({ key: 'config.mfa', area: 'Security', severity: 'warning', title: 'Staff two-step sign-in is not required', evidence: {} });
      if (/localhost|127\.0\.0\.1/.test(this.cfg.connect.webUrl + this.cfg.connect.publicApiUrl)) add({ key: 'config.urls', area: 'Settings', severity: 'critical', title: 'Website or API address is set to localhost', evidence: {} });
    });

    this.snapshot = snap;
    return out;
  }

  // ---------- running ----------
  /** Runs every check, updates the list of problems, and emails admins about new critical ones. */
  async run() {
    if (this.running) return this.summary();
    this.running = true;
    try {
      const fired = await this.collect();
      const keys = fired.map((f) => f.key);
      for (const f of fired) {
        await this.db.query(
          `insert into watch_findings (key, area, severity, title, evidence) values ($1, $2, $3, $4, $5)
           on conflict (key) do update set severity = $3, title = $4, evidence = $5, last_seen = now(), occurrences = watch_findings.occurrences + 1,
             status = case when watch_findings.status = 'resolved' then 'open' when watch_findings.status = 'snoozed' and watch_findings.snoozed_until < now() then 'open' else watch_findings.status end,
             resolved_at = case when watch_findings.status = 'resolved' then null else watch_findings.resolved_at end,
             notified_at = case when watch_findings.status = 'resolved' then null else watch_findings.notified_at end,
             explanation = case when watch_findings.status = 'resolved' then null else watch_findings.explanation end`,
          [f.key, f.area, f.severity, f.title, JSON.stringify(f.evidence)]);
      }
      await this.db.query(`update watch_findings set status = 'resolved', resolved_at = now() where status in ('open','snoozed') and not (key = any($1::text[]))`, [keys]);
      await this.db.query(`delete from app_errors where last_seen < now() - interval '14 days'`);
      await this.db.query(`delete from watch_findings where status = 'resolved' and resolved_at < now() - interval '30 days'`);
      this.lastRun = new Date();
      await this.autoExplain();
      await this.notify();
    } finally { this.running = false; }
    return this.summary();
  }

  /** New server errors get an AI diagnosis straight away (a few per run, so cost stays small). */
  private async autoExplain() {
    if (!this.cfg.aiServiceUrl) return;
    const rows = (await this.db.query<{ key: string }>(`select key from watch_findings where status = 'open' and key like 'error:%' and explanation is null order by last_seen desc limit 3`)).rows;
    for (const r of rows) { try { await this.explain(r.key); } catch { /* the playbook still shows */ } }
  }

  private async notify() {
    if (!(await this.settings()).emailAlerts) return;
    const fresh = (await this.db.query<{ key: string; title: string; evidence: Record<string, unknown> }>(`select key, title, evidence from watch_findings where status = 'open' and severity = 'critical' and notified_at is null`)).rows;
    if (!fresh.length) return;
    const admins = (await this.db.query<{ id: string }>(`select id from users where role = 'platform_admin' and status = 'active' and email is not null`)).rows;
    for (const f of fresh) {
      const p = playbookFor(f.key, f.evidence);
      const body = `desloop Watch found a problem that needs attention.\n\n${f.title}\n\n${p.what}\n\nFirst step: ${p.fix[0]}\n\nOpen the admin area → AI Watch for the full explanation: ${this.cfg.connect.webUrl}/admin#watch`;
      for (const a of admins) await this.outbox.enqueue(a.id, 'email', `desloop Watch: ${f.title}`, body, `watch:${f.key}:${new Date().toISOString().slice(0, 10)}`).catch(() => false);
      await this.db.query('update watch_findings set notified_at = now() where key = $1', [f.key]);
    }
  }

  // ---------- what the screen shows ----------
  async summary() {
    const c = (await this.db.query<{ critical: number; warning: number; info: number }>(
      `select count(*) filter (where severity = 'critical')::int critical, count(*) filter (where severity = 'warning')::int warning, count(*) filter (where severity = 'info')::int info from watch_findings where status = 'open'`)).rows[0];
    return { status: c.critical ? 'critical' : c.warning ? 'warning' : 'ok', ...c, lastRun: this.lastRun };
  }

  async overview() {
    const findings = (await this.db.query(
      `select key, area, severity, title, evidence, status, first_seen as "firstSeen", last_seen as "lastSeen", occurrences, snoozed_until as "snoozedUntil", explanation
         from watch_findings where status in ('open','snoozed') order by case severity when 'critical' then 0 when 'warning' then 1 else 2 end, last_seen desc`)).rows;
    const resolved = (await this.db.query(`select key, title, severity, resolved_at as "resolvedAt" from watch_findings where status = 'resolved' order by resolved_at desc limit 8`)).rows;
    return {
      ...(await this.summary()), settings: await this.settings(), metrics: this.snapshot, aiConfigured: !!this.cfg.aiServiceUrl,
      findings: findings.map((f: any) => ({ ...f, playbook: playbookFor(f.key, f.evidence) })), recentlyFixed: resolved,
    };
  }

  // ---------- AI ----------
  private async ai(kind: string, material: string): Promise<string> {
    try { return await this.assist.suggest(kind, material); }
    catch (e) {
      if (e instanceof HttpException && (e.getStatus() === 503 || e.getStatus() === 502)) throw new ServiceUnavailableException('The AI is not available right now. The written fix steps on this screen still apply.');
      throw e;
    }
  }

  /** Asks the AI to diagnose one problem. Only scrubbed facts about the app are sent, never anything about a person. */
  async explain(key: string, adminId?: string) {
    const f = (await this.db.query<{ area: string; title: string; evidence: Record<string, unknown> }>('select area, title, evidence from watch_findings where key = $1', [key])).rows[0];
    if (!f) throw new NotFoundException('That problem is not on the list');
    if (adminId) await this.limits.reserve(adminId, 'watch');
    const p = playbookFor(key, f.evidence);
    const material = [
      `Problem: ${f.title} (area: ${f.area})`, `Details: ${scrub(JSON.stringify(f.evidence), 1800)}`,
      `Known explanation: ${p.what}`, `Usual causes: ${p.why.join(' | ')}`,
      'The app: a NestJS API on Render (free plan), a Next.js website, a Python FastAPI AI service, and a Neon Postgres database.',
    ].join('\n').slice(0, 5800);
    const text = await this.ai('watch_diagnose', material);
    const explanation = { text: scrub(text, 2500), source: 'ai', at: new Date().toISOString() };
    await this.db.query('update watch_findings set explanation = $2 where key = $1', [key, JSON.stringify(explanation)]);
    if (adminId) await this.audit.log({ actorId: adminId, action: 'watch.explain', entity: 'watch_finding', meta: { key } });
    return explanation;
  }

  async ask(adminId: string, question: string) {
    await this.limits.reserve(adminId, 'watch');
    const sum = await this.overview();
    const material = [
      `Question from the founder: ${scrub(question, 600)}`,
      `Overall status: ${sum.status}. Last check: ${sum.lastRun ?? 'not yet'}`,
      `Open problems:\n${sum.findings.map((f: any) => `- [${f.severity}] ${f.title} (${f.area}), seen ${f.occurrences} times`).join('\n') || 'none'}`,
      `Numbers: ${JSON.stringify(sum.metrics)}`,
      'The app: a NestJS API on Render (free plan), a Next.js website, a Python FastAPI AI service, and a Neon Postgres database.',
    ].join('\n').slice(0, 5800);
    const text = await this.ai('watch_ask', material);
    await this.audit.log({ actorId: adminId, action: 'watch.ask', entity: 'watch' });
    return { text: scrub(text, 2500) };
  }

  // ---------- admin actions ----------
  async snooze(adminId: string, key: string, hours: number, ip?: string) {
    const r = await this.db.query(`update watch_findings set status = 'snoozed', snoozed_until = now() + ($2 || ' hours')::interval where key = $1 and status = 'open'`, [key, String(hours)]);
    if (!r.rowCount) throw new NotFoundException('That problem is not open');
    await this.audit.log({ actorId: adminId, action: 'watch.snooze', entity: 'watch_finding', ip, meta: { key, hours } });
    return this.overview();
  }
  async reopen(adminId: string, key: string, ip?: string) {
    const r = await this.db.query(`update watch_findings set status = 'open', snoozed_until = null where key = $1 and status = 'snoozed'`, [key]);
    if (!r.rowCount) throw new BadRequestException('That problem is not snoozed');
    await this.audit.log({ actorId: adminId, action: 'watch.reopen', entity: 'watch_finding', ip, meta: { key } });
    return this.overview();
  }
}
