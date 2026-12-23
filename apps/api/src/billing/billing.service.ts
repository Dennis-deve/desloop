import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig, Plan } from '../config';
import { DatabaseService } from '../db/database.service';
import { person } from '../grow/common';
import { MarketService } from '../grow/market';
import { ExamsService } from '../exams/exams.service';
import { ReferralService } from '../grow/referrals';
import { PaystackClient, PaystackTransaction } from './paystack.client';

type Source = 'webhook' | 'verify';

@Injectable()
export class BillingService {
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly paystack: PaystackClient,
    private readonly market: MarketService,
    private readonly exams: ExamsService,
    private readonly referrals: ReferralService,
  ) {}

  /** Parents pay for their family. Adult learners pay for themselves. Children never pay. */
  private async assertPayer(userId: string) {
    const p = await person(this.db, userId);
    if (p.role !== 'parent' && !(p.role === 'student' && p.band === 'adult')) throw new ForbiddenException('Only a parent or an adult learner can manage a plan');
  }

  plans() {
    return { enabled: this.paystack.enabled && this.cfg.billingPlans.length > 0, plans: this.cfg.billingPlans };
  }

  async status(parentId: string) {
    await this.assertPayer(parentId);
    const sub = await this.db.query<{ plan_id: string; current_period_end: Date }>(
      'select plan_id, current_period_end from subscriptions where parent_id = $1',
      [parentId],
    );
    const { rows: payments } = await this.db.query(
      `select reference, plan_id as "planId", amount_minor as "amountMinor", currency, status, created_at as "createdAt", paid_at as "paidAt"
       from payments where parent_id = $1 order by created_at desc limit 5`,
      [parentId],
    );
    const end = sub.rows[0]?.current_period_end;
    return {
      active: !!end && end.getTime() > Date.now(),
      planId: sub.rows[0]?.plan_id ?? null,
      currentPeriodEnd: end ? end.toISOString() : null,
      payments,
    };
  }

  async checkout(parentId: string, planId: string, ip?: string) {
    await this.assertPayer(parentId);
    if (!this.paystack.enabled) throw new ServiceUnavailableException('Payments are not set up yet');
    const plan = this.cfg.billingPlans.find((p) => p.id === planId);
    if (!plan) throw new BadRequestException('Unknown plan');
    const { rows } = await this.db.query<{ email: string }>('select email from users where id = $1', [parentId]);
    if (!rows[0]?.email) throw new BadRequestException('This account has no email address');

    const reference = `dl_${randomBytes(15).toString('base64url')}`;
    await this.db.query(
      `insert into payments (parent_id, plan_id, reference, amount_minor, currency, interval_days) values ($1, $2, $3, $4, $5, $6)`,
      [parentId, plan.id, reference, plan.amountMinor, plan.currency, plan.intervalDays],
    );
    try {
      const { authorizationUrl } = await this.paystack.initialize({
        email: rows[0].email,
        amountMinor: plan.amountMinor,
        currency: plan.currency,
        reference,
        metadata: { planId: plan.id, product: 'desloop' },
      });
      await this.audit.log({ actorId: parentId, action: 'billing.checkout_started', entity: 'payment', entityId: reference, ip, meta: { planId: plan.id } });
      return { authorizationUrl, reference };
    } catch (err) {
      await this.db.query(`update payments set status = 'failed' where reference = $1 and status = 'pending'`, [reference]);
      throw err;
    }
  }

  /** The parent's browser came back from Paystack: confirm with Paystack directly instead of trusting the browser. */
  async verify(parentId: string, reference: string) {
    const own = await this.db.query('select 1 from payments where reference = $1 and parent_id = $2', [reference, parentId]);
    if (!own.rowCount) throw new NotFoundException();
    const { rows } = await this.db.query<{ status: string }>('select status from payments where reference = $1', [reference]);
    if (rows[0].status === 'pending') {
      const tx = await this.paystack.verify(reference);
      await this.settle(tx, 'verify');
    }
    const after = await this.db.query<{ status: string }>('select status from payments where reference = $1', [reference]);
    return { reference, status: after.rows[0].status, ...(await this.status(parentId)) };
  }

  /** Called after the webhook signature has been checked. Always safe to call twice for the same payment. */
  async handleWebhook(event: { event?: string; data?: PaystackTransaction }) {
    if (event.event !== 'charge.success' || !event.data?.reference) return; // other events are acknowledged and ignored
    await this.settle(event.data, 'webhook');
  }

  /**
   * Marks a payment paid and extends the subscription. Checks amount and currency against what we asked for,
   * and only the first call that flips pending -> succeeded extends the period, so retries and replays do nothing.
   */
  private async settle(tx: PaystackTransaction, source: Source): Promise<void> {
    let notOurs = false;
    await this.db.tx(async (c) => {
      const { rows } = await c.query<{ id: string; parent_id: string; plan_id: string; amount_minor: number; currency: string; interval_days: number; status: string }>(
        'select id, parent_id, plan_id, amount_minor, currency, interval_days, status from payments where reference = $1 for update',
        [tx.reference],
      );
      const p = rows[0];
      if (!p) { notOurs = true; return; } // not a subscription payment: the marketplace gets a look after this transaction
      if (p.status !== 'pending') return;

      if (tx.status !== 'success') {
        if (tx.status === 'failed' || tx.status === 'reversed') await c.query(`update payments set status = 'failed' where id = $1`, [p.id]);
        return; // 'abandoned' and other states stay pending: the parent may still finish paying
      }
      if (tx.amount !== p.amount_minor || String(tx.currency).toUpperCase() !== p.currency) {
        await this.audit.log({ action: 'billing.amount_mismatch', entity: 'payment', entityId: tx.reference, meta: { expected: p.amount_minor, got: tx.amount, source } }, c);
        return; // stays pending and unpaid
      }

      await c.query(`update payments set status = 'succeeded', paid_at = now(), provider_id = $2 where id = $1`, [p.id, String(tx.id)]);
      // Renewing early adds to the time left instead of overlapping it.
      await c.query(
        `insert into subscriptions (parent_id, plan_id, current_period_end)
         values ($1, $2, now() + make_interval(days => $3))
         on conflict (parent_id) do update set
           plan_id = excluded.plan_id,
           current_period_end = greatest(subscriptions.current_period_end, now()) + make_interval(days => $3),
           updated_at = now()`,
        [p.parent_id, p.plan_id, p.interval_days],
      );
      await this.referrals.onPayment(c, p.id, p.parent_id, p.amount_minor, p.currency);
      await this.audit.log({ actorId: p.parent_id, action: 'billing.payment_succeeded', entity: 'payment', entityId: tx.reference, meta: { source, planId: p.plan_id } }, c);
    });
    if (notOurs && !(await this.market.settle(tx))) await this.exams.settle(tx); // each ignores references that are not its own
  }

  async rejectedWebhook(ip?: string) {
    await this.audit.log({ action: 'billing.webhook_rejected', ip });
  }
}
