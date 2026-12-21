import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService, Queryable } from '../db/database.service';
import { isAdult, person } from './common';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I, easy to read out loud

/**
 * One level only: a referrer earns on the people they invited who pay, never on those people's own invitees.
 * Commission is a percentage of each payment for a limited number of months, held for a refund period, and paid by a person.
 */
@Injectable()
export class ReferralService {
  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig, private readonly db: DatabaseService, private readonly audit: AuditService) {}

  terms() {
    const c = this.cfg;
    return { percent: c.referralPercent, months: c.referralMonths, holdDays: c.referralHoldDays, minPayoutMinor: c.referralMinPayoutMinor };
  }

  private async adult(userId: string) {
    const p = await person(this.db, userId);
    if (!isAdult(p)) throw new ForbiddenException('Sharing and earning is for adults (18 or older)');
    return p;
  }

  /** Used at sign-up. Unknown codes are ignored quietly, so codes cannot be guessed by trying them. */
  async resolve(c: Queryable, code: string | undefined): Promise<string | null> {
    if (!code) return null;
    const { rows } = await c.query<{ user_id: string }>('select user_id from referral_codes where code = $1', [code.toUpperCase()]);
    return rows[0]?.user_id ?? null;
  }

  async join(userId: string, acceptTerms: boolean) {
    await this.adult(userId);
    if (!acceptTerms) throw new BadRequestException('Please accept the terms to get your link');
    for (let i = 0; i < 5; i++) {
      const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
      try {
        await this.db.query('insert into referral_codes (user_id, code) values ($1, $2) on conflict (user_id) do nothing', [userId, code]);
        break;
      } catch (e: any) { if (e.code !== '23505') throw e; }
    }
    return this.mine(userId);
  }

  async mine(userId: string) {
    await this.adult(userId);
    const code = (await this.db.query<{ code: string }>('select code from referral_codes where user_id = $1', [userId])).rows[0]?.code ?? null;
    const invited = (await this.db.query<{ n: number }>('select count(*)::int as n from users where referred_by = $1', [userId])).rows[0].n;
    const paying = (await this.db.query<{ n: number }>('select count(distinct referred_id)::int as n from referral_commissions where referrer_id = $1 and status <> $2', [userId, 'void'])).rows[0].n;
    const totals = await this.db.query<{ currency: string; holding: number; payable: number; paid: number }>(
      `select currency,
              coalesce(sum(amount_minor) filter (where status = 'pending' and available_at > now()), 0)::int as holding,
              coalesce(sum(amount_minor) filter (where status = 'pending' and available_at <= now()), 0)::int as payable,
              coalesce(sum(amount_minor) filter (where status = 'paid'), 0)::int as paid
         from referral_commissions where referrer_id = $1 group by currency`, [userId]);
    return { code, invited, paying, totals: totals.rows, terms: this.terms() };
  }

  /** Called inside the payment transaction, after Paystack has confirmed the exact amount. A replay adds nothing. */
  async onPayment(c: Queryable, paymentId: string, payerId: string, amountMinor: number, currency: string): Promise<void> {
    const { rows } = await c.query<{ referred_by: string | null }>('select referred_by from users where id = $1', [payerId]);
    const referrer = rows[0]?.referred_by;
    if (!referrer || referrer === payerId) return;
    const has = await c.query('select 1 from referral_codes where user_id = $1', [referrer]); // the referrer must still be in the program
    if (!has.rowCount) return;
    const count = (await c.query<{ n: number }>(`select count(*)::int as n from referral_commissions where referrer_id = $1 and referred_id = $2 and status <> 'void'`, [referrer, payerId])).rows[0].n;
    if (count >= this.cfg.referralMonths) return;
    const amount = Math.floor((amountMinor * this.cfg.referralPercent) / 100);
    if (amount <= 0) return;
    await c.query(
      `insert into referral_commissions (referrer_id, referred_id, payment_id, amount_minor, currency, available_at)
       values ($1, $2, $3, $4, $5, now() + make_interval(days => $6)) on conflict (payment_id) do nothing`,
      [referrer, payerId, paymentId, amount, currency, this.cfg.referralHoldDays],
    );
  }

  // ---- Admin ----
  async ledger() {
    const { rows } = await this.db.query(
      `select c.referrer_id as "referrerId", u.display_name as name, u.email, c.currency,
              coalesce(sum(c.amount_minor) filter (where c.status = 'pending' and c.available_at <= now()), 0)::int as payable,
              coalesce(sum(c.amount_minor) filter (where c.status = 'pending' and c.available_at > now()), 0)::int as holding,
              coalesce(sum(c.amount_minor) filter (where c.status = 'paid'), 0)::int as paid
         from referral_commissions c join users u on u.id = c.referrer_id
        group by c.referrer_id, u.display_name, u.email, c.currency
        order by 5 desc, 6 desc`);
    return { referrers: rows, minPayoutMinor: this.cfg.referralMinPayoutMinor };
  }

  /** The admin pays the person outside the app (mobile money or bank), then records it here. This marks everything payable as paid. */
  async markPaid(adminId: string, referrerId: string, currency: string, note?: string) {
    if (this.cfg.requirePayeeProfile && !(await this.db.query('select 1 from payee_profiles where user_id = $1', [referrerId])).rowCount) {
      throw new ConflictException('This person has not given payout and tax details yet. Ask them to add them under Earn by sharing.');
    }
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ id: string; amount_minor: number }>(
        `select id, amount_minor from referral_commissions where referrer_id = $1 and currency = $2 and status = 'pending' and available_at <= now() for update`, [referrerId, currency]);
      const total = rows.reduce((n, r) => n + r.amount_minor, 0);
      if (total <= 0) throw new NotFoundException('Nothing is payable for this person');
      if (total < this.cfg.referralMinPayoutMinor) throw new ConflictException('Below the minimum payout');
      const payout = (await c.query<{ id: string }>(
        'insert into referral_payouts (referrer_id, amount_minor, currency, note, paid_by) values ($1, $2, $3, $4, $5) returning id', [referrerId, total, currency, note ?? null, adminId])).rows[0];
      await c.query('update referral_commissions set status = $1, payout_id = $2 where id = any($3::uuid[])', ['paid', payout.id, rows.map((r) => r.id)]);
      await this.audit.log({ actorId: adminId, action: 'referral.payout_recorded', entity: 'user', entityId: referrerId, meta: { total, currency } }, c);
      return { payoutId: payout.id, amountMinor: total, currency };
    });
  }

  /** Cancels a commission that has not been paid, for fraud or a refund. */
  async voidCommissionsFor(adminId: string, referredId: string) {
    const r = await this.db.query(`update referral_commissions set status = 'void' where referred_id = $1 and status = 'pending'`, [referredId]);
    await this.audit.log({ actorId: adminId, action: 'referral.commissions_voided', entity: 'user', entityId: referredId, meta: { count: r.rowCount } });
    return { voided: r.rowCount };
  }
}
