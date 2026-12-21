import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { Inject } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { PaystackClient, PaystackTransaction } from '../billing/paystack.client';
import { DatabaseService } from '../db/database.service';
import { isAdult, person } from './common';

export const MARKET_FEE_PERCENT = 10;
export const LICENCES = {
  'personal-use': 'Buyer may use it for themselves. No reselling or sharing.',
  'classroom-use': 'Buyer may use it with their own learners. No reselling.',
  'cc-by': 'Anyone may reuse and adapt it if they credit the author.',
  cc0: 'Free for any use, no credit needed.',
} as const;
export const fee = (amount: number) => Math.round((amount * MARKET_FEE_PERCENT) / 100);

const MAX_FILES_BYTES = 200_000;

/** A first automatic pass before a person reviews the listing. It catches the obvious, not everything. */
const RISKY: [RegExp, string][] = [
  [/<script[^>]+src\s*=\s*["']?https?:/i, 'loads a script from another website'],
  [/document\.cookie|localStorage\.getItem\(['"]token/i, 'reads cookies or sign-in tokens'],
  [/child_process|os\.system\(|subprocess\.|rm\s+-rf|powershell/i, 'runs system commands'],
  [/\beval\s*\(|new Function\s*\(/i, 'runs text as code'],
  [/[^\s@]+@[^\s@]+\.[^\s@]+/, 'contains an email address'],
];
export function screenFiles(files: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [name, text] of Object.entries(files)) for (const [re, why] of RISKY) if (re.test(text)) out.push(`${name} ${why}`);
  return out;
}

/** Listings are reviewed by a person before anyone can see them. Only verified adults sell; only adults buy. */
@Injectable()
export class MarketService {
  constructor(private readonly db: DatabaseService, private readonly paystack: PaystackClient, private readonly audit: AuditService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  private async adult(userId: string) {
    const p = await person(this.db, userId);
    if (!isAdult(p)) throw new ForbiddenException('The marketplace is for adults (18 or older)');
    return p;
  }

  info() {
    return { feePercent: MARKET_FEE_PERCENT, licences: LICENCES, paymentsEnabled: this.paystack.enabled };
  }

  async applySeller(userId: string, legalName: string, confirm18: boolean) {
    await this.adult(userId);
    if (!confirm18) throw new BadRequestException('Please confirm you are 18 or older');
    await this.db.query(
      `insert into market_sellers (user_id, legal_name) values ($1, $2)
       on conflict (user_id) do update set legal_name = excluded.legal_name, status = case when market_sellers.status = 'verified' then 'verified' else 'pending' end`,
      [userId, legalName],
    );
    return this.sellerStatus(userId);
  }

  async sellerStatus(userId: string) {
    const { rows } = await this.db.query(
      'select status, legal_name as "legalName", payout_label as "payoutLabel", subaccount_code is not null as "payoutsReady" from market_sellers where user_id = $1',
      [userId],
    );
    return rows[0] ?? { status: 'none' };
  }

  banks() { return this.paystack.enabled ? this.paystack.banks() : Promise.resolve([]); }

  /** Paid sales settle straight to the seller through a Paystack split. desloop never holds the seller's share. */
  async setupPayouts(userId: string, dto: { bankCode: string; accountNumber: string }) {
    await this.adult(userId);
    const s = await this.sellerStatus(userId);
    if (s.status !== 'verified') throw new ForbiddenException('You can set up payouts once desloop has verified you as a seller');
    if (!this.paystack.enabled) throw new ServiceUnavailableException('Payments are not set up yet');
    const { subaccountCode } = await this.paystack.createSubaccount({ businessName: s.legalName, bankCode: dto.bankCode, accountNumber: dto.accountNumber });
    const label = `Account ending ${dto.accountNumber.slice(-4)}`;
    await this.db.query('update market_sellers set subaccount_code = $2, payout_label = $3 where user_id = $1', [userId, subaccountCode, label]);
    await this.audit.log({ actorId: userId, action: 'market.payouts_set_up', entity: 'user', entityId: userId });
    return this.sellerStatus(userId);
  }

  async createListing(userId: string, dto: { title: string; description: string; licence: keyof typeof LICENCES; priceMinor: number; files: Record<string, string>; kind?: 'file' | 'agent' }) {
    await this.adult(userId);
    const s = await this.sellerStatus(userId);
    if (s.status !== 'verified') throw new ForbiddenException('You can list things once desloop has verified you as a seller');
    if (dto.priceMinor > 0 && !s.payoutsReady) throw new BadRequestException('Set up payouts before you list a paid item');
    if (dto.priceMinor > 0 && this.cfg.requirePayeeProfile && !(await this.db.query('select 1 from payee_profiles where user_id = $1', [userId])).rowCount) throw new BadRequestException('Add your tax details before you list a paid item');
    if (JSON.stringify(dto.files).length > MAX_FILES_BYTES) throw new BadRequestException('The files are too large (200 KB limit)');
    if (!Object.keys(dto.files).length) throw new BadRequestException('Add at least one file');
    const problems = screenFiles(dto.files);
    if (problems.length) throw new BadRequestException({ message: 'Automatic checks found problems', problems });
    const { rows } = await this.db.query(
      `insert into market_listings (seller_id, title, description, licence, price_minor, files, kind) values ($1, $2, $3, $4, $5, $6, $7) returning id, status`,
      [userId, dto.title, dto.description, dto.licence, dto.priceMinor, JSON.stringify(dto.files), dto.kind ?? 'file'],
    );
    return rows[0];
  }

  async mine(userId: string) {
    const { rows } = await this.db.query(
      `select l.id, l.kind, l.title, l.status, l.price_minor as "priceMinor", l.review_note as "reviewNote",
              (select count(*)::int from market_purchases p where p.listing_id = l.id and p.status = 'paid') as sales
         from market_listings l where l.seller_id = $1 order by l.created_at desc`,
      [userId],
    );
    return { listings: rows };
  }

  async browse(userId: string) {
    await this.adult(userId);
    const { rows } = await this.db.query(
      `select l.id, l.kind, l.title, l.description, l.licence, l.price_minor as "priceMinor", l.currency, s.legal_name as seller,
              exists (select 1 from market_purchases p where p.listing_id = l.id and p.buyer_id = $1 and p.status = 'paid') as owned
         from market_listings l join market_sellers s on s.user_id = l.seller_id
        where l.status = 'approved' and s.status = 'verified' and (l.price_minor = 0 or s.subaccount_code is not null) order by l.created_at desc limit 100`,
      [userId],
    );
    return { listings: rows.map((r: any) => ({ ...r, licenceText: LICENCES[r.licence as keyof typeof LICENCES], feeMinor: fee(r.priceMinor) })) };
  }

  /** Free items are given straight away. Paid items go to Paystack and are only released when Paystack confirms the amount. */
  async buy(userId: string, listingId: string) {
    const p = await this.adult(userId);
    const { rows } = await this.db.query<{ id: string; seller_id: string; price_minor: number; currency: string; subaccount_code: string | null }>(
      `select l.id, l.seller_id, l.price_minor, l.currency, s.subaccount_code from market_listings l join market_sellers s on s.user_id = l.seller_id
        where l.id = $1 and l.status = 'approved' and s.status = 'verified'`,
      [listingId],
    );
    const l = rows[0];
    if (!l) throw new NotFoundException();
    if (l.seller_id === userId) throw new BadRequestException('This is your own listing');
    const owned = await this.db.query(`select 1 from market_purchases where listing_id = $1 and buyer_id = $2 and status = 'paid'`, [listingId, userId]);
    if (owned.rowCount) throw new ConflictException('You already have this');
    const reference = `mk_${randomBytes(15).toString('base64url')}`;
    if (l.price_minor === 0) {
      await this.db.query(
        `insert into market_purchases (listing_id, buyer_id, reference, amount_minor, fee_minor, currency, status, paid_at) values ($1, $2, $3, 0, 0, $4, 'paid', now())`,
        [listingId, userId, reference, l.currency],
      );
      return { status: 'paid', reference };
    }
    if (!this.paystack.enabled) throw new ServiceUnavailableException('Payments are not set up yet');
    if (!l.subaccount_code) throw new ConflictException('This seller has not set up payouts yet');
    if (!p.email) throw new BadRequestException('This account has no email address');
    await this.db.query(
      `insert into market_purchases (listing_id, buyer_id, reference, amount_minor, fee_minor, currency, split) values ($1, $2, $3, $4, $5, $6, true)`,
      [listingId, userId, reference, l.price_minor, fee(l.price_minor), l.currency],
    );
    try {
      const { authorizationUrl } = await this.paystack.initialize({ email: p.email, amountMinor: l.price_minor, currency: l.currency, reference, metadata: { product: 'desloop-market', listingId }, split: { subaccount: l.subaccount_code, flatFeeMinor: fee(l.price_minor) } });
      return { status: 'pending', reference, authorizationUrl };
    } catch (err) {
      await this.db.query(`update market_purchases set status = 'failed' where reference = $1`, [reference]);
      throw err instanceof BadGatewayException ? err : new BadGatewayException('The payment provider could not be reached');
    }
  }

  /** Called by the billing webhook for any reference it does not recognise. Safe to call twice. */
  async settle(tx: PaystackTransaction): Promise<boolean> {
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ id: string; amount_minor: number; currency: string; status: string; buyer_id: string }>(
        'select id, amount_minor, currency, status, buyer_id from market_purchases where reference = $1 for update', [tx.reference]);
      const p = rows[0];
      if (!p) return false;
      if (p.status !== 'pending') return true;
      if (tx.status === 'failed' || tx.status === 'reversed') await c.query(`update market_purchases set status = 'failed' where id = $1`, [p.id]);
      else if (tx.status === 'success') {
        if (tx.amount !== p.amount_minor || String(tx.currency).toUpperCase() !== p.currency) {
          await this.audit.log({ action: 'market.amount_mismatch', entity: 'market_purchase', entityId: tx.reference }, c);
        } else {
          await c.query(`update market_purchases set status = 'paid', paid_at = now() where id = $1`, [p.id]);
          await this.audit.log({ actorId: p.buyer_id, action: 'market.purchase_paid', entity: 'market_purchase', entityId: tx.reference }, c);
        }
      }
      return true;
    });
  }

  async verify(userId: string, reference: string) {
    const { rows } = await this.db.query<{ status: string }>('select status from market_purchases where reference = $1 and buyer_id = $2', [reference, userId]);
    if (!rows[0]) throw new NotFoundException();
    if (rows[0].status === 'pending') await this.settle(await this.paystack.verify(reference));
    const after = await this.db.query<{ status: string }>('select status from market_purchases where reference = $1', [reference]);
    return { reference, status: after.rows[0].status };
  }

  /** Files are only handed over to people who bought (or got) the item, and to its seller. */
  async download(userId: string, listingId: string) {
    const { rows } = await this.db.query<{ title: string; licence: string; files: Record<string, string>; seller_id: string }>(
      'select title, licence, files, seller_id from market_listings where id = $1', [listingId]);
    const l = rows[0];
    if (!l) throw new NotFoundException();
    if (l.seller_id !== userId) {
      const own = await this.db.query(`select 1 from market_purchases where listing_id = $1 and buyer_id = $2 and status = 'paid'`, [listingId, userId]);
      if (!own.rowCount) throw new ForbiddenException('Get this item first');
    }
    return { title: l.title, licence: l.licence, licenceText: LICENCES[l.licence as keyof typeof LICENCES], files: l.files };
  }

  // ---- Reviewers (platform admin) ----
  async reviewQueue() {
    const sellers = await this.db.query(`select user_id as "userId", legal_name as "legalName", created_at as "createdAt" from market_sellers where status = 'pending' order by created_at`);
    const listings = await this.db.query(
      `select l.id, l.kind, l.title, l.description, l.licence, l.price_minor as "priceMinor", l.files, s.legal_name as seller
         from market_listings l join market_sellers s on s.user_id = l.seller_id where l.status = 'pending' order by l.created_at`,
    );
    return { sellers: sellers.rows, listings: listings.rows };
  }

  async verifySeller(adminId: string, userId: string, ok: boolean) {
    const { rowCount } = await this.db.query(`update market_sellers set status = $2, reviewed_by = $3 where user_id = $1`, [userId, ok ? 'verified' : 'rejected', adminId]);
    if (!rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: adminId, action: ok ? 'market.seller_verified' : 'market.seller_rejected', entity: 'user', entityId: userId });
    return { userId, status: ok ? 'verified' : 'rejected' };
  }

  async decideListing(adminId: string, id: string, to: 'approved' | 'rejected' | 'removed', note?: string) {
    const { rowCount } = await this.db.query(`update market_listings set status = $2, review_note = $3, reviewed_by = $4 where id = $1`, [id, to, note ?? null, adminId]);
    if (!rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: adminId, action: `market.listing_${to}`, entity: 'market_listing', entityId: id });
    return { id, status: to };
  }
}
