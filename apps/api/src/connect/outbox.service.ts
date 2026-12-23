import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';

export type Fetcher = typeof fetch;
const DRAIN_MS = 60_000;
const MAX_ATTEMPTS = 4;

/**
 * Email and SMS. Messages are queued first and sent by a worker, so a slow provider never slows a request,
 * and a failure is retried. Children never get either: only accounts with their own email (adults, parents).
 */
@Injectable()
export class OutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(OutboxService.name);
  private timer?: NodeJS.Timeout;
  /** Replaceable in tests. */
  fetcher: Fetcher = (...a) => fetch(...a);

  constructor(private readonly db: DatabaseService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.drain().catch((e) => this.log.warn(`Outbox drain failed: ${(e as Error).message}`)), DRAIN_MS);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  status() { return { email: !!this.cfg.connect.mail.provider, sms: !!this.cfg.connect.sms.provider }; }

  /** Queue a message for a grown-up who asked for it. Returns false when there is nothing to send to or the channel is off. */
  async enqueue(userId: string, channel: 'email' | 'sms', subject: string, body: string, dedupeKey?: string): Promise<boolean> {
    if (!this.status()[channel]) return false;
    const u = (await this.db.query(
      `select u.email, u.role, u.age_band, coalesce(p.email, true) as want_email, coalesce(p.sms, false) as want_sms, p.phone
         from users u left join notify_prefs p on p.user_id = u.id where u.id = $1 and u.status = 'active'`, [userId])).rows[0];
    if (!u || (u.role === 'student' && u.age_band !== 'adult')) return false; // never a child
    const to = channel === 'email' ? (u.want_email ? u.email : null) : (u.want_sms ? u.phone : null);
    if (!to) return false;
    const r = await this.db.query(
      `insert into outbox (user_id, channel, to_addr, subject, body, dedupe_key) values ($1,$2,$3,$4,$5,$6) on conflict do nothing`,
      [userId, channel, to, subject, body.slice(0, channel === 'sms' ? 300 : 5000), dedupeKey ?? null]);
    return (r.rowCount ?? 0) > 0;
  }

  async drain(limit = 50): Promise<{ sent: number; failed: number }> {
    let sent = 0, failed = 0;
    await this.db.tx(async (c) => {
      if (!(await c.query('select pg_try_advisory_xact_lock(727002) as ok')).rows[0].ok) return;
      const { rows } = await c.query(`select * from outbox where status = 'queued' order by created_at limit $1 for update skip locked`, [limit]);
      for (const m of rows) {
        try {
          await this.send(m.channel, m.to_addr, m.subject ?? '', m.body);
          await c.query(`update outbox set status='sent', sent_at=now(), attempts=attempts+1, to_addr='' where id=$1`, [m.id]); // the address is not kept once sent
          sent++;
        } catch (e) {
          const dead = m.attempts + 1 >= MAX_ATTEMPTS;
          await c.query(`update outbox set status=$2, attempts=attempts+1, last_error=$3, to_addr=case when $2='failed' then '' else to_addr end where id=$1`, [m.id, dead ? 'failed' : 'queued', (e as Error).message.slice(0, 200)]);
          if (dead) failed++;
        }
      }
    });
    return { sent, failed };
  }

  private async send(channel: string, to: string, subject: string, body: string) {
    const { mail, sms } = this.cfg.connect;
    if (channel === 'email') {
      const r = await this.fetcher('https://api.resend.com/emails', {
        method: 'POST', headers: { authorization: `Bearer ${mail.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: mail.from, to: [to], subject, text: body }), signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(`email provider answered ${r.status}`);
      return;
    }
    if (sms.provider === 'arkesel') {
      const r = await this.fetcher('https://sms.arkesel.com/api/v2/sms/send', {
        method: 'POST', headers: { 'api-key': sms.apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ sender: sms.sender || 'desloop', message: body, recipients: [to] }), signal: AbortSignal.timeout(10_000),
      });
      const d = (await r.json().catch(() => ({}))) as { status?: string };
      if (!r.ok || (d.status && d.status !== 'success')) throw new Error(`sms provider answered ${r.status}${d.status ? ` (${d.status})` : ''}`);
      return;
    }
    const form = new URLSearchParams({ username: sms.username, to, message: body });
    if (sms.sender) form.set('from', sms.sender);
    const r = await this.fetcher('https://api.africastalking.com/version1/messaging', {
      method: 'POST', headers: { apiKey: sms.apiKey, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body: form, signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`sms provider answered ${r.status}`);
  }
}
