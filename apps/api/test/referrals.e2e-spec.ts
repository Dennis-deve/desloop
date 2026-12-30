import { createHmac } from 'node:crypto';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { ModulesService } from '../src/modules/modules.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture , contactFor } from './helpers';

const SECRET = 'sk_test_fake_secret';

describe('referrals, adult billing and split payments', () => {
  let t: TestApp;
  let ps: Server;
  let initCalls: any[] = [];
  let admin: string;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });

  beforeAll(async () => {
    ps = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        if (req.url === '/transaction/initialize') {
          const body = JSON.parse(raw);
          initCalls.push(body);
          res.end(JSON.stringify({ status: true, data: { authorization_url: `https://checkout.paystack.test/${body.reference}`, reference: body.reference } }));
        } else if (req.url?.startsWith('/bank')) {
          res.end(JSON.stringify({ status: true, data: [{ name: 'Test Bank', code: '044', secret: 'x' }] }));
        } else if (req.url === '/subaccount') {
          const body = JSON.parse(raw);
          initCalls.push({ subaccountRequest: body });
          res.end(JSON.stringify({ status: true, data: { subaccount_code: 'ACCT_test123' } }));
        } else { res.statusCode = 404; res.end('{}'); }
      });
    });
    await new Promise<void>((r) => ps.listen(0, '127.0.0.1', r));
    Object.assign(process.env, {
      PAYSTACK_BASE_URL: `http://127.0.0.1:${(ps.address() as AddressInfo).port}`, PAYSTACK_SECRET_KEY: SECRET,
      BILLING_CALLBACK_URL: 'https://app.example.test/billing/return', BILLING_PLANS: JSON.stringify([{ id: 'plan', name: 'Plan', amountMinor: 3000, currency: 'GHS', intervalDays: 30 }]),
      REFERRAL_MONTHS: '2', REFERRAL_MIN_PAYOUT_MINOR: '400',
    });
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
    await new Promise((r) => ps.close(r));
    for (const k of ['PAYSTACK_BASE_URL', 'PAYSTACK_SECRET_KEY', 'BILLING_CALLBACK_URL', 'BILLING_PLANS', 'REFERRAL_MONTHS', 'REFERRAL_MIN_PAYOUT_MINOR']) delete process.env[k];
  });
  beforeEach(async () => {
    initCalls = [];
    await resetDb(t.db);
    await t.db.query('truncate payments, subscriptions cascade');
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
    for (const k of ['referrals', 'marketplace', 'billing']) await call('PUT', `/studio/modules/${k}`, admin, { enabled: true });
    await t.app.get(ModulesService).reload();
  });

  const signup = async (email: string, role = 'parent', ref?: string) => {
    const r = await http(t.baseUrl, 'POST', '/auth/register', { body: { email, ...contactFor(email), password: PASSWORD, displayName: 'Kofi Mensah', role, ...(role === 'adult_learner' ? { confirmAdult: true } : {}), ...(ref ? { referralCode: ref } : {}) } });
    expect(r.status).toBe(201);
    return r.body.accessToken as string;
  };
  const join = async (tk: string) => (await call('POST', '/referrals/join', tk, { acceptTerms: true })).body.code as string;
  const idOf = async (email: string) => (await t.db.query('select id from users where email = $1', [email])).rows[0].id as string;
  const sign = (raw: string) => createHmac('sha512', SECRET).update(raw).digest('hex');
  async function pay(tk: string, over: object = {}) {
    const co = await call('POST', '/billing/checkout', tk, { planId: 'plan' });
    expect(co.status).toBe(200);
    const raw = JSON.stringify({ event: 'charge.success', data: { id: 1, reference: co.body.reference, status: 'success', amount: 3000, currency: 'GHS', ...over } });
    const send = () => fetch(`${t.baseUrl}/billing/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-paystack-signature': sign(raw) }, body: raw });
    await send();
    return send; // calling it again is a replay
  }
  const commissions = async () => (await t.db.query('select amount_minor, status, referrer_id from referral_commissions order by created_at')).rows;

  it('only adults who accept the terms get a link, and it stays the same', async () => {
    const f = await studentFixture(t.baseUrl);
    expect((await call('POST', '/referrals/join', f.student.accessToken, { acceptTerms: true })).status).toBe(403);
    const teacher = await signup('t@example.com', 'teacher');
    expect((await call('POST', '/referrals/join', teacher, { acceptTerms: false })).status).toBe(400);
    const code = await join(teacher);
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    expect(await join(teacher)).toBe(code);
    expect((await call('GET', '/referrals/me', teacher)).body.terms).toMatchObject({ percent: 10, months: 2, holdDays: 30 });
  });

  it('a sign-up with a code is linked to its owner, and an unknown code is ignored', async () => {
    const owner = await signup('o@example.com', 'teacher');
    const code = await join(owner);
    await signup('a@example.com', 'parent', code.toLowerCase());
    await signup('b@example.com', 'parent', 'ZZZZZZZZ');
    const refs = (await t.db.query('select email, referred_by from users where email in ($1, $2)', ['a@example.com', 'b@example.com'])).rows;
    expect(refs.find((r: any) => r.email === 'a@example.com').referred_by).toBe(await idOf('o@example.com'));
    expect(refs.find((r: any) => r.email === 'b@example.com').referred_by).toBeNull();
    expect((await call('GET', '/referrals/me', owner)).body).toMatchObject({ invited: 1, paying: 0 });
  });

  it('pays commission on a confirmed payment only, once per payment, for a limited number of months', async () => {
    const owner = await signup('o@example.com', 'teacher');
    const code = await join(owner);
    const friend = await signup('f@example.com', 'parent', code);
    expect((await call('POST', '/billing/checkout', friend, { planId: 'plan' })).status).toBe(200);
    expect(await commissions()).toHaveLength(0); // started but unpaid
    await pay(friend, { amount: 1 }); // wrong amount: Paystack says 1, plan says 3000
    expect(await commissions()).toHaveLength(0);
    const replay = await pay(friend);
    await replay(); await replay();
    expect(await commissions()).toEqual([{ amount_minor: 300, status: 'pending', referrer_id: await idOf('o@example.com') }]);
    await pay(friend);
    await pay(friend); // a third payment is beyond the 2 months
    expect(await commissions()).toHaveLength(2);
  });

  it('is one level only: the person who invited your inviter earns nothing from you', async () => {
    const a = await signup('a@example.com', 'teacher');
    const aCode = await join(a);
    const b = await signup('b@example.com', 'teacher', aCode);
    const bCode = await join(b);
    const c = await signup('c@example.com', 'parent', bCode);
    await pay(c);
    const rows = await commissions();
    expect(rows).toHaveLength(1);
    expect(rows[0].referrer_id).toBe(await idOf('b@example.com'));
  });

  it('holds commission for refunds, then an admin records the payout once, above the minimum', async () => {
    const owner = await signup('o@example.com', 'teacher');
    const code = await join(owner);
    const friend = await signup('f@example.com', 'parent', code);
    const ownerId = await idOf('o@example.com');
    await pay(friend);
    let mine = (await call('GET', '/referrals/me', owner)).body;
    expect(mine.totals[0]).toMatchObject({ holding: 300, payable: 0, paid: 0 });
    expect((await call('POST', `/referrals/ledger/${ownerId}/pay`, owner, { currency: 'GHS' })).status).toBe(403); // not an admin
    expect((await call('POST', `/referrals/ledger/${ownerId}/pay`, admin, { currency: 'GHS' })).status).toBe(409); // no payout and tax details yet
    await t.db.query(`insert into payee_profiles (user_id, legal_name, country, residency, no_tax_id_reason, method, provider, account_enc, account_last4) values ($1, 'Owner', 'GH', 'resident', 'not registered for tax', 'mobile_money', 'MTN', 'x', '1234')`, [ownerId]);
    expect((await call('POST', `/referrals/ledger/${ownerId}/pay`, admin, { currency: 'GHS' })).status).toBe(404); // still held
    await t.db.query(`update referral_commissions set available_at = now() - interval '1 day'`);
    expect((await call('POST', `/referrals/ledger/${ownerId}/pay`, admin, { currency: 'GHS' })).status).toBe(409); // 300 is below the 400 minimum
    await pay(friend);
    await t.db.query(`update referral_commissions set available_at = now() - interval '1 day'`);
    expect((await call('GET', '/referrals/ledger', admin)).body.referrers[0]).toMatchObject({ payable: 600, holding: 0 });
    const paid = await call('POST', `/referrals/ledger/${ownerId}/pay`, admin, { currency: 'GHS', note: 'MoMo 1 Dec' });
    expect(paid.body).toMatchObject({ amountMinor: 600, currency: 'GHS' });
    expect((await call('POST', `/referrals/ledger/${ownerId}/pay`, admin, { currency: 'GHS' })).status).toBe(404); // nothing left, so no double payment
    mine = (await call('GET', '/referrals/me', owner)).body;
    expect(mine.totals[0]).toMatchObject({ payable: 0, paid: 600 });
  });

  it('an admin can cancel unpaid commissions for a fraudulent account', async () => {
    const owner = await signup('o@example.com', 'teacher');
    const code = await join(owner);
    const friend = await signup('f@example.com', 'parent', code);
    await pay(friend);
    expect((await call('POST', `/referrals/void/${await idOf('f@example.com')}`, admin)).body.voided).toBe(1);
    expect((await commissions())[0].status).toBe('void');
  });

  it('adult learners can pay for themselves and earn their inviter a commission; children cannot pay', async () => {
    const owner = await signup('o@example.com', 'teacher');
    const code = await join(owner);
    const learner = await signup('l@example.com', 'adult_learner', code);
    await pay(learner);
    expect(await commissions()).toHaveLength(1);
    expect((await call('GET', '/billing/status', learner)).body.active).toBe(true);
    const f = await studentFixture(t.baseUrl);
    expect((await call('POST', '/billing/checkout', f.student.accessToken, { planId: 'plan' })).status).toBe(403);
    expect((await call('GET', '/billing/status', f.student.accessToken)).status).toBe(403);
  });

  describe('marketplace split payments', () => {
    const listing = { title: 'Landing page template', description: 'A clean one-page site for a small shop.', licence: 'personal-use', priceMinor: 5000, files: { 'index.html': '<h1>Shop</h1>' } };
    async function seller() {
      const s = await signup('seller@example.com', 'adult_learner');
      await call('POST', '/market/seller', s, { legalName: 'Kofi Mensah', confirm18: true });
      await call('POST', `/market/review/sellers/${await idOf('seller@example.com')}`, admin, { ok: true });
      return s;
    }

    it('lists banks, creates a subaccount, and never stores the account number', async () => {
      const s = await seller();
      expect((await call('GET', '/market/banks', s)).body.banks).toEqual([{ name: 'Test Bank', code: '044' }]);
      expect((await call('POST', '/market/seller/payout', s, { bankCode: '044', accountNumber: 'abc' })).status).toBe(400);
      const r = await call('POST', '/market/seller/payout', s, { bankCode: '044', accountNumber: '0123456789' });
      expect(r.body).toMatchObject({ payoutsReady: true, payoutLabel: 'Account ending 6789' });
      expect(initCalls.at(-1).subaccountRequest).toMatchObject({ settlement_bank: '044', account_number: '0123456789', percentage_charge: 0 });
      const dump = JSON.stringify((await t.db.query('select * from market_sellers')).rows);
      expect(dump).not.toContain('0123456789');
    });

    it('paid items need payouts set up, and a sale is sent to Paystack as a split with desloop keeping the fee', async () => {
      const s = await seller();
      const early = await call('POST', '/market/listings', s, listing);
      expect(early.status).toBe(400);
      await call('POST', '/market/seller/payout', s, { bankCode: '044', accountNumber: '0123456789' });
      expect((await call('POST', '/market/listings', s, listing)).status).toBe(400); // tax details still missing
      await t.db.query(`insert into payee_profiles (user_id, legal_name, country, residency, no_tax_id_reason, method) select user_id, 'Test Seller', 'GH', 'resident', 'not registered for tax', 'paystack' from market_sellers`);
      const made = await call('POST', '/market/listings', s, listing);
      expect(made.status).toBe(201);
      await call('POST', `/market/review/listings/${made.body.id}/approve`, admin);
      const buyer = await signup('buyer@example.com', 'adult_learner');
      const r = await call('POST', `/market/listings/${made.body.id}/buy`, buyer);
      expect(r.status).toBe(200);
      expect(initCalls.at(-1)).toMatchObject({ amount: 5000, subaccount: 'ACCT_test123', transaction_charge: 500, bearer: 'subaccount' });
      expect((await t.db.query('select split from market_purchases')).rows[0].split).toBe(true);
    });
  });
});
