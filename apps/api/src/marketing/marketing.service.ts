import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../connect/outbox.service';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';

export const AUDIENCES = ['waitlist', 'waitlist_parents', 'waitlist_learners', 'waitlist_schools', 'parents', 'adults', 'teachers', 'school_admins', 'all_opted_in'] as const;
export const AUDIENCE_LABEL: Record<string, string> = {
  waitlist: 'Everyone on the waitlist', waitlist_parents: 'Waitlist: parents', waitlist_learners: 'Waitlist: adult learners', waitlist_schools: 'Waitlist: schools',
  parents: 'Parents who opted in', adults: 'Adult learners who opted in', teachers: 'Teachers who opted in', school_admins: 'School admins who opted in', all_opted_in: 'Everyone who opted in, and the waitlist',
};
export const campaignSchema = z.object({
  subject: z.string().trim().min(3).max(150),
  body: z.string().trim().min(10).max(8000),
  audience: z.enum(AUDIENCES),
}).strict();
const MAX_RECIPIENTS = 5000;

interface Recipient { email: string; name: string; token: string }

/** Email marketing, done fairly: only people who said yes (a waitlist box or a settings switch), every email has a one-click unsubscribe, and nothing goes to children. */
@Injectable()
export class MarketingService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, private readonly outbox: OutboxService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  // ---- unsubscribe tokens: kind.id.signature, no database lookup needed to check them
  private sign(kind: 'u' | 'w', id: string) { return createHmac('sha256', this.cfg.jwtSecret).update(`unsub:${kind}:${id}`).digest('hex').slice(0, 32); }
  token(kind: 'u' | 'w', id: string) { return `${kind}.${id}.${this.sign(kind, id)}`; }
  link(kind: 'u' | 'w', id: string) { return `${this.cfg.connect.webUrl}/unsubscribe?t=${this.token(kind, id)}`; }

  async unsubscribe(token: string) {
    const [kind, id, sig] = token.split('.');
    const ok = (kind === 'u' || kind === 'w') && /^[0-9a-f-]{36}$/i.test(id ?? '') && sig && sig.length === 32 && timingSafeEqual(Buffer.from(sig), Buffer.from(this.sign(kind, id)));
    if (!ok) throw new BadRequestException('This unsubscribe link is not valid');
    if (kind === 'u') {
      await this.db.query(`insert into notify_prefs (user_id, marketing_email) values ($1, false) on conflict (user_id) do update set marketing_email = false, marketing_at = null`, [id]);
      await this.audit.log({ actorId: id, action: 'account.marketing_opt_out', entity: 'user', entityId: id, meta: { via: 'link' } });
    } else {
      await this.db.query('update waitlist set unsubscribed_at = coalesce(unsubscribed_at, now()) where id = $1', [id]);
    }
    return { ok: true };
  }

  // ---- who gets it
  private async recipients(audience: string): Promise<Recipient[]> {
    const out = new Map<string, Recipient>();
    const wlKinds: Record<string, string[]> = { waitlist: ['learner', 'parent', 'school', 'teacher', 'ambassador'], waitlist_parents: ['parent'], waitlist_learners: ['learner'], waitlist_schools: ['school'], all_opted_in: ['learner', 'parent', 'school', 'teacher', 'ambassador'] };
    if (wlKinds[audience]) {
      const { rows } = await this.db.query(`select id, name, lower(email) as email from waitlist where kind = any($1) and unsubscribed_at is null and status not in ('declined', 'archived') order by created_at`, [wlKinds[audience]]);
      for (const r of rows) if (!out.has(r.email)) out.set(r.email, { email: r.email, name: r.name, token: this.token('w', r.id) });
    }
    const userRoles: Record<string, string> = { parents: `u.role = 'parent'`, adults: `(u.role = 'student' and u.age_band = 'adult')`, teachers: `u.role = 'teacher'`, school_admins: `u.role = 'school_admin'`, all_opted_in: `(u.role in ('parent', 'teacher', 'school_admin') or (u.role = 'student' and u.age_band = 'adult'))` };
    if (userRoles[audience]) {
      const { rows } = await this.db.query(
        `select u.id, u.display_name as name, lower(u.email) as email from users u join notify_prefs p on p.user_id = u.id
          where p.marketing_email and u.email is not null and u.status = 'active' and ${userRoles[audience]} order by u.created_at`);
      for (const r of rows) if (!out.has(r.email)) out.set(r.email, { email: r.email, name: r.name, token: this.token('u', r.id) });
    }
    return [...out.values()];
  }

  async audiences() {
    const res = [];
    for (const a of AUDIENCES) res.push({ key: a, label: AUDIENCE_LABEL[a], count: (await this.recipients(a)).length });
    return res;
  }

  private compose(body: string, r: Recipient, waitlist: boolean) {
    const first = r.name.trim().split(/\s+/)[0] || 'there';
    const why = waitlist ? 'You are getting this because you joined the desloop Academy list.' : 'You are getting this because you chose to hear from us in your desloop settings.';
    return `${body.replace(/\{\{\s*name\s*\}\}/gi, first)}\n\n--\n${why}\nUnsubscribe with one click: ${this.cfg.connect.webUrl}/unsubscribe?t=${r.token}\ndesloop Academy by Destech Solutions, Ghana`;
  }

  // ---- campaigns
  list() { return this.db.query(`select id, subject, audience, status, recipients, created_at as "createdAt", sent_at as "sentAt" from campaigns order by created_at desc limit 50`).then((r) => r.rows); }

  async get(id: string) {
    const c = (await this.db.query(`select id, subject, body, audience, status, recipients, created_at as "createdAt", sent_at as "sentAt" from campaigns where id = $1`, [id])).rows[0];
    if (!c) throw new NotFoundException('No such campaign');
    const stats = (await this.db.query(`select status, count(*)::int n from outbox where campaign_id = $1 group by status`, [id])).rows;
    return { ...c, delivery: Object.fromEntries(stats.map((s: any) => [s.status, s.n])), audienceLabel: AUDIENCE_LABEL[c.audience] };
  }

  async create(d: z.infer<typeof campaignSchema>, actorId: string) {
    const r = await this.db.query(`insert into campaigns (subject, body, audience, created_by) values ($1,$2,$3,$4) returning id`, [d.subject, d.body, d.audience, actorId]);
    await this.audit.log({ actorId, action: 'campaign.create', entity: 'campaign', entityId: r.rows[0].id, meta: { audience: d.audience } });
    return { id: r.rows[0].id };
  }

  async update(id: string, d: z.infer<typeof campaignSchema>, actorId: string) {
    const r = await this.db.query(`update campaigns set subject = $2, body = $3, audience = $4 where id = $1 and status = 'draft'`, [id, d.subject, d.body, d.audience]);
    if (!r.rowCount) throw new ConflictException('Only a draft can be changed');
    await this.audit.log({ actorId, action: 'campaign.update', entity: 'campaign', entityId: id });
    return { ok: true };
  }

  async preview(id: string) {
    const c = await this.get(id);
    const r = await this.recipients(c.audience);
    const sample = r[0] ?? { email: 'sample@example.com', name: 'Ama Mensah', token: 'u.sample.sample' };
    return { recipients: r.length, tooMany: r.length > MAX_RECIPIENTS, text: this.compose(c.body, sample, c.audience.startsWith('waitlist')), subject: c.subject };
  }

  async test(id: string, actorId: string) {
    if (!this.outbox.status().email) throw new ServiceUnavailableException('Email is not set up yet (RESEND_API_KEY)');
    const c = await this.get(id);
    const me = (await this.db.query('select email, display_name from users where id = $1', [actorId])).rows[0];
    if (!me?.email) throw new BadRequestException('Your admin account has no email address');
    await this.outbox.enqueueTo('email', me.email, `[TEST] ${c.subject}`, this.compose(c.body, { email: me.email, name: me.display_name, token: this.token('u', actorId) }, false), { dedupeKey: `test:${id}:${Date.now()}` });
    await this.outbox.drain(5).catch(() => undefined);
    return { sentTo: me.email };
  }

  async send(id: string, actorId: string, ip?: string) {
    if (!this.outbox.status().email) throw new ServiceUnavailableException('Email is not set up yet (RESEND_API_KEY)');
    const c = await this.get(id);
    const r = await this.recipients(c.audience);
    if (!r.length) throw new BadRequestException('Nobody is in this audience yet');
    if (r.length > MAX_RECIPIENTS) throw new BadRequestException(`That is more than ${MAX_RECIPIENTS} people. Send to a smaller audience.`);
    const claimed = await this.db.query(`update campaigns set status = 'sending' where id = $1 and status = 'draft' returning id`, [id]); // only once, even if clicked twice
    if (!claimed.rowCount) throw new ConflictException('This campaign was already sent');
    const waitlist = c.audience.startsWith('waitlist');
    let queued = 0;
    for (const x of r) if (await this.outbox.enqueueTo('email', x.email, c.subject, this.compose(c.body, x, waitlist), { campaignId: id })) queued++;
    await this.db.query(`update campaigns set status = 'sent', recipients = $2, sent_at = now() where id = $1`, [id, queued]);
    await this.audit.log({ actorId, action: 'campaign.send', entity: 'campaign', entityId: id, ip, meta: { audience: c.audience, recipients: queued } });
    return { queued };
  }
}
