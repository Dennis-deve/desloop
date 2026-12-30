import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomInt } from 'crypto';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { RESERVED_USERNAMES, USERNAME, normalizePhone } from '../common/phone';
import { OutboxService } from '../connect/outbox.service';
import { DatabaseService } from '../db/database.service';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const CODE_MINUTES = 10; const MAX_TRIES = 5; const RESEND_SECONDS = 60;

export const contactSchema = z.object({
  username: z.string().trim().toLowerCase().regex(USERNAME, 'Use 3 to 30 letters, numbers, dots, dashes or underscores, with at least one letter').refine((u) => !RESERVED_USERNAMES.has(u), 'That username is not available').optional(),
  phone: z.string().trim().max(30).optional(),
  signinEmail: z.boolean().optional(), signinSms: z.boolean().optional(), marketingEmail: z.boolean().optional(),
}).strict();
export const verifySchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'The code has 6 digits') }).strict();

/** A person's contacts: username, phone (confirmed by a text message), and what they want to receive. */
@Injectable()
export class ContactService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, private readonly outbox: OutboxService) {}

  async get(userId: string) {
    const r = (await this.db.query(
      `select u.username, u.email, u.phone, u.phone_verified_at is not null as "phoneVerified", u.role, u.age_band as "ageBand",
              coalesce(p.signin_email, true) as "signinEmail", coalesce(p.signin_sms, true) as "signinSms", coalesce(p.marketing_email, false) as "marketingEmail"
         from users u left join notify_prefs p on p.user_id = u.id where u.id = $1`, [userId])).rows[0];
    if (!r) throw new NotFoundException();
    const child = r.role === 'student' && r.ageBand !== 'adult';
    return { ...r, canReceiveMessages: !child, channels: this.outbox.status() };
  }

  async update(userId: string, d: z.infer<typeof contactSchema>, ip?: string) {
    const cur = await this.get(userId);
    if (!cur.canReceiveMessages && (d.phone !== undefined || d.signinEmail || d.signinSms || d.marketingEmail)) throw new BadRequestException('Children do not get messages. A parent manages contacts.');
    let sendCode = false;
    await this.db.tx(async (c) => {
      if (d.username && d.username !== cur.username) {
        try { await c.query('update users set username = $2, updated_at = now() where id = $1', [userId, d.username]); }
        catch (e) { if ((e as { code?: string }).code === '23505') throw new ConflictException('That username is taken. Please choose another.'); throw e; }
        await this.audit.log({ actorId: userId, action: 'account.username_changed', entity: 'user', entityId: userId }, c);
      }
      if (d.phone !== undefined) {
        const n = d.phone === '' ? null : normalizePhone(d.phone);
        if (d.phone !== '' && !n) throw new BadRequestException('Enter a phone number with its country code, like +233 20 123 4567, or start with 0 for Ghana');
        if (n !== cur.phone) {
          await c.query('update users set phone = $2, phone_verified_at = null, updated_at = now() where id = $1', [userId, n]);
          await c.query('delete from phone_codes where user_id = $1', [userId]);
          await this.audit.log({ actorId: userId, action: 'account.phone_changed', entity: 'user', entityId: userId, ip }, c);
          sendCode = !!n;
        }
      }
      if (d.signinEmail !== undefined || d.signinSms !== undefined || d.marketingEmail !== undefined) {
        await c.query(
          `insert into notify_prefs (user_id, signin_email, signin_sms, marketing_email, marketing_at) values ($1, coalesce($2, true), coalesce($3, true), coalesce($4, false), case when $4 then now() end)
           on conflict (user_id) do update set signin_email = coalesce($2, notify_prefs.signin_email), signin_sms = coalesce($3, notify_prefs.signin_sms),
             marketing_email = coalesce($4, notify_prefs.marketing_email), marketing_at = case when $4 is true then now() when $4 is false then null else notify_prefs.marketing_at end`,
          [userId, d.signinEmail ?? null, d.signinSms ?? null, d.marketingEmail ?? null]);
        if (d.marketingEmail !== undefined) await this.audit.log({ actorId: userId, action: d.marketingEmail ? 'account.marketing_opt_in' : 'account.marketing_opt_out', entity: 'user', entityId: userId }, c);
      }
    });
    if (sendCode) await this.sendPhoneCode(userId).catch(() => undefined);
    return this.get(userId);
  }

  /** Text a 6-digit code to the phone on the account. One a minute at most. */
  async sendPhoneCode(userId: string): Promise<{ sent: boolean }> {
    const u = (await this.db.query<{ phone: string | null; verified: boolean; role: string; age_band: string | null }>('select phone, phone_verified_at is not null as verified, role, age_band from users where id = $1', [userId])).rows[0];
    if (!u?.phone || u.verified || (u.role === 'student' && u.age_band !== 'adult')) return { sent: false };
    const recent = (await this.db.query(`select 1 from phone_codes where user_id = $1 and sent_at > now() - make_interval(secs => $2)`, [userId, RESEND_SECONDS])).rowCount;
    if (recent) throw new HttpException('Please wait a minute before asking for another code', HttpStatus.TOO_MANY_REQUESTS);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.db.query(
      `insert into phone_codes (user_id, phone, code_hash, expires_at, attempts, sent_at) values ($1,$2,$3, now() + make_interval(mins => $4), 0, now())
       on conflict (user_id) do update set phone = $2, code_hash = $3, expires_at = now() + make_interval(mins => $4), attempts = 0, sent_at = now()`,
      [userId, u.phone, sha(`${userId}:${code}`), CODE_MINUTES]);
    const sent = await this.outbox.enqueueTo('sms', u.phone, '', `desloop: your confirmation code is ${code}. It works for ${CODE_MINUTES} minutes. Never share it.`, { userId });
    return { sent };
  }

  async verifyPhone(userId: string, code: string, ip?: string) {
    const row = (await this.db.query<{ phone: string; code_hash: string; expires_at: Date; attempts: number }>('select phone, code_hash, expires_at, attempts from phone_codes where user_id = $1', [userId])).rows[0];
    if (!row || row.expires_at.getTime() < Date.now()) throw new BadRequestException('That code has expired. Ask for a new one.');
    if (row.attempts >= MAX_TRIES) throw new HttpException('Too many wrong codes. Ask for a new one.', HttpStatus.TOO_MANY_REQUESTS);
    if (sha(`${userId}:${code}`) !== row.code_hash) {
      await this.db.query('update phone_codes set attempts = attempts + 1 where user_id = $1', [userId]);
      throw new BadRequestException('That code is not right');
    }
    try {
      await this.db.tx(async (c) => {
        await c.query('update users set phone_verified_at = now() where id = $1 and phone = $2', [userId, row.phone]);
        await c.query('delete from phone_codes where user_id = $1', [userId]);
        await this.audit.log({ actorId: userId, action: 'account.phone_verified', entity: 'user', entityId: userId, ip }, c);
      });
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ConflictException('This phone number is already confirmed on another account');
      throw e;
    }
    return this.get(userId);
  }
}
