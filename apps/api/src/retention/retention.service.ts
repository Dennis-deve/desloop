import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';

/**
 * Clean-up of OPERATIONAL data that has no reason to live forever. Each rule says what it removes and why.
 * Never touched here: learner progress and projects, safeguarding cases, payments, payout and tax records.
 * Those periods need your lawyer's decision (see docs/legal), so they stay until someone removes them on purpose.
 */
export interface Rule { key: string; what: string; why: string; days: number; count: string; remove: string }

const RULES: Rule[] = [
  { key: 'refresh_tokens', what: 'Expired or signed-out login tokens', why: 'They can never be used again and only add risk.', days: 30,
    count: `select count(*)::int n from refresh_tokens where coalesce(revoked_at, expires_at) < now() - make_interval(days => $1)`,
    remove: `delete from refresh_tokens where coalesce(revoked_at, expires_at) < now() - make_interval(days => $1)` },
  { key: 'sso_flows', what: 'Finished or expired social sign-in attempts', why: 'One-time codes; nothing needs them after they expire.', days: 7,
    count: `select count(*)::int n from sso_flows where expires_at < now() - make_interval(days => $1)`,
    remove: `delete from sso_flows where expires_at < now() - make_interval(days => $1)` },
  { key: 'notifications', what: 'Old in-app notifications', why: 'Reminders and nudges stop being useful after a few months.', days: 180,
    count: `select count(*)::int n from notifications where created_at < now() - make_interval(days => $1)`,
    remove: `delete from notifications where created_at < now() - make_interval(days => $1)` },
  { key: 'outbox', what: 'Sent or failed emails and text messages', why: 'They hold email addresses and phone numbers.', days: 90,
    count: `select count(*)::int n from outbox where status <> 'queued' and created_at < now() - make_interval(days => $1)`,
    remove: `delete from outbox where status <> 'queued' and created_at < now() - make_interval(days => $1)` },
];
const DAY_MS = 86_400_000;
const LOCK = 727003;

@Injectable()
export class RetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(RetentionService.name);
  private timer?: NodeJS.Timeout;
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  onModuleInit() {
    if (!this.cfg.retentionEnabled) return;
    this.timer = setInterval(() => void this.run(null).catch((e) => this.log.warn(`Clean-up failed: ${(e as Error).message}`)), DAY_MS);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private rules(): Rule[] {
    const out = [...RULES];
    if (this.cfg.retentionAuditDays > 0) {
      const days = Math.max(this.cfg.retentionAuditDays, 365); // never less than a year, whatever is configured
      out.push({ key: 'audit_log', what: 'Old audit-log rows', why: 'Set by you after legal advice.', days,
        count: `select count(*)::int n from audit_log where at < now() - make_interval(days => $1)`,
        remove: `delete from audit_log where at < now() - make_interval(days => $1)` });
    }
    return out;
  }

  /** What would be removed, without removing anything. */
  async preview() {
    const rules = [];
    for (const r of this.rules()) rules.push({ key: r.key, what: r.what, why: r.why, olderThanDays: r.days, rows: (await this.db.query<{ n: number }>(r.count, [r.days])).rows[0].n });
    return { enabled: this.cfg.retentionEnabled, rules, kept: ['Learner progress and projects', 'Safeguarding cases', 'Payments, payout and tax records'] };
  }

  /** Removes what the rules say. One runner at a time; every run is written to the audit log. */
  async run(actorId: string | null, ip?: string) {
    const c = await this.db.pool.connect();
    try {
      if (!(await c.query('select pg_try_advisory_lock($1) as ok', [LOCK])).rows[0].ok) return { skipped: true, removed: {} as Record<string, number> };
      const removed: Record<string, number> = {};
      for (const r of this.rules()) removed[r.key] = (await c.query(r.remove, [r.days])).rowCount ?? 0;
      await c.query('select pg_advisory_unlock($1)', [LOCK]);
      await this.audit.log({ actorId, action: 'retention.run', entity: 'system', entityId: undefined, ip, meta: removed });
      return { skipped: false, removed };
    } finally { c.release(); }
  }
}
