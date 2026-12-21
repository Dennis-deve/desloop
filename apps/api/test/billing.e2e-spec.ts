import { createHmac } from 'node:crypto';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { PASSWORD, TestApp, createChild, createTestApp, http, loginStudent, registerParent, resetDb } from './helpers';

const SECRET = 'sk_test_fake_secret';
const PLANS = [{ id: 'family-monthly', name: 'Family monthly', amountMinor: 3000, currency: 'GHS', intervalDays: 30 }];

describe('billing (Paystack)', () => {
  let t: TestApp;
  let ps: Server;
  let initCalls: any[] = [];
  let verifyResult: any = { status: 'success' };
  let initMode: 'ok' | 'fail' = 'ok';

  beforeAll(async () => {
    ps = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        if (req.url === '/transaction/initialize') {
          const body = JSON.parse(raw);
          initCalls.push({ auth: req.headers.authorization, body });
          if (initMode === 'fail') { res.statusCode = 400; res.end(JSON.stringify({ status: false, message: 'nope' })); return; }
          res.end(JSON.stringify({ status: true, data: { authorization_url: `https://checkout.paystack.test/${body.reference}`, reference: body.reference } }));
        } else if (req.url?.startsWith('/transaction/verify/')) {
          const reference = decodeURIComponent(req.url.split('/').pop()!);
          const planned = initCalls.find((c) => c.body.reference === reference)?.body;
          res.end(JSON.stringify({ status: true, data: { id: 987, reference, amount: planned?.amount ?? 0, currency: planned?.currency ?? 'GHS', ...verifyResult } }));
        } else { res.statusCode = 404; res.end('{}'); }
      });
    });
    await new Promise<void>((r) => ps.listen(0, '127.0.0.1', r));
    process.env.PAYSTACK_BASE_URL = `http://127.0.0.1:${(ps.address() as AddressInfo).port}`;
    process.env.PAYSTACK_SECRET_KEY = SECRET;
    process.env.BILLING_CALLBACK_URL = 'https://app.example.test/billing/return';
    process.env.BILLING_PLANS = JSON.stringify(PLANS);
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
    await new Promise((r) => ps.close(r));
    for (const k of ['PAYSTACK_BASE_URL', 'PAYSTACK_SECRET_KEY', 'BILLING_CALLBACK_URL', 'BILLING_PLANS']) delete process.env[k];
  });

  let parent: string;
  beforeEach(async () => {
    initCalls = []; verifyResult = { status: 'success' }; initMode = 'ok';
    await resetDb(t.db);
    await t.db.query('truncate payments, subscriptions cascade');
    parent = (await registerParent(t.baseUrl)).accessToken;
  });

  const checkout = (body: object = { planId: 'family-monthly' }, tk = parent) => http(t.baseUrl, 'POST', '/billing/checkout', { token: tk, body });
  const status = (tk = parent) => http(t.baseUrl, 'GET', '/billing/status', { token: tk });
  const sign = (raw: string, key = SECRET) => createHmac('sha512', key).update(raw).digest('hex');
  async function webhook(payload: object, opts: { key?: string; signature?: string | null } = {}) {
    const raw = JSON.stringify(payload);
    const signature = opts.signature === undefined ? sign(raw, opts.key) : opts.signature;
    return fetch(`${t.baseUrl}/billing/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(signature ? { 'x-paystack-signature': signature } : {}) },
      body: raw,
    });
  }
  const success = (reference: string, over: object = {}) => ({ event: 'charge.success', data: { id: 555, reference, status: 'success', amount: 3000, currency: 'GHS', ...over } });

  it('lists plans for parents', async () => {
    const r = await http(t.baseUrl, 'GET', '/billing/plans', { token: parent });
    expect(r.body).toMatchObject({ enabled: true, plans: [{ id: 'family-monthly', amountMinor: 3000, currency: 'GHS' }] });
  });

  it('starts a checkout with the server price, mobile money enabled, and the callback address', async () => {
    const r = await checkout({ planId: 'family-monthly', amountMinor: 1, amount: 1 }); // a browser trying to set its own price
    expect(r.status).toBe(200);
    expect(r.body.authorizationUrl).toBe(`https://checkout.paystack.test/${r.body.reference}`);
    expect(initCalls).toHaveLength(1);
    expect(initCalls[0].auth).toBe(`Bearer ${SECRET}`);
    expect(initCalls[0].body).toMatchObject({ amount: 3000, currency: 'GHS', email: 'parent@example.com', callback_url: 'https://app.example.test/billing/return' });
    expect(initCalls[0].body.channels).toContain('mobile_money');
    const { rows } = await t.db.query('select amount_minor, status from payments');
    expect(rows).toEqual([{ amount_minor: 3000, status: 'pending' }]);
  });

  it('rejects unknown plans, students, and signed-out callers', async () => {
    expect((await checkout({ planId: 'free-forever' })).status).toBe(400);
    const child = await createChild(t.baseUrl, parent);
    const student = (await loginStudent(t.baseUrl, child.username, child.password)).accessToken;
    expect((await checkout({ planId: 'family-monthly' }, student)).status).toBe(403);
    expect((await http(t.baseUrl, 'POST', '/billing/checkout', { body: { planId: 'family-monthly' } })).status).toBe(401);
  });

  it('marks the payment failed and answers 502 when Paystack refuses', async () => {
    initMode = 'fail';
    expect((await checkout()).status).toBe(502);
    const { rows } = await t.db.query('select status from payments');
    expect(rows[0].status).toBe('failed');
  });

  it('activates the subscription when a correctly signed webhook arrives', async () => {
    const { reference } = (await checkout()).body;
    expect((await status()).body.active).toBe(false);
    expect((await webhook(success(reference))).status).toBe(200);
    const s = (await status()).body;
    expect(s.active).toBe(true);
    expect(s.planId).toBe('family-monthly');
    const days = (new Date(s.currentPeriodEnd).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
    expect(s.payments[0]).toMatchObject({ status: 'succeeded', amountMinor: 3000 });
  });

  it('refuses a forged or unsigned webhook and does not activate anything', async () => {
    const { reference } = (await checkout()).body;
    expect((await webhook(success(reference), { key: 'sk_live_attacker' })).status).toBe(401);
    expect((await webhook(success(reference), { signature: null })).status).toBe(401);
    expect((await webhook(success(reference), { signature: 'zz' })).status).toBe(401);
    expect((await status()).body.active).toBe(false);
    const { rows } = await t.db.query(`select count(*)::int as n from audit_log where action = 'billing.webhook_rejected'`);
    expect(rows[0].n).toBe(3);
  });

  it('does not extend the subscription when the same webhook is delivered again', async () => {
    const { reference } = (await checkout()).body;
    await webhook(success(reference));
    const first = (await status()).body.currentPeriodEnd;
    for (let i = 0; i < 3; i++) expect((await webhook(success(reference))).status).toBe(200);
    expect((await status()).body.currentPeriodEnd).toBe(first);
  });

  it('ignores a success with the wrong amount or currency', async () => {
    const a = (await checkout()).body.reference;
    await webhook(success(a, { amount: 100 }));
    expect((await status()).body.active).toBe(false);
    await webhook(success(a, { currency: 'USD' }));
    expect((await status()).body.active).toBe(false);
    const { rows } = await t.db.query(`select count(*)::int as n from audit_log where action = 'billing.amount_mismatch'`);
    expect(rows[0].n).toBe(2);
    await webhook(success(a)); // the genuine one still works
    expect((await status()).body.active).toBe(true);
  });

  it('acknowledges unknown references and other events without doing anything', async () => {
    expect((await webhook(success('dl_not_ours_at_all'))).status).toBe(200);
    expect((await webhook({ event: 'transfer.success', data: { reference: 'x' } })).status).toBe(200);
    expect((await status()).body.active).toBe(false);
  });

  it('confirms with Paystack when the parent returns, even if the webhook is late', async () => {
    const { reference } = (await checkout()).body;
    const r = await http(t.baseUrl, 'POST', '/billing/verify', { token: parent, body: { reference } });
    expect(r.body).toMatchObject({ status: 'succeeded', active: true });
  });

  it('keeps a payment pending when Paystack says it was abandoned, and fails it when Paystack says failed', async () => {
    const a = (await checkout()).body.reference;
    verifyResult = { status: 'abandoned' };
    expect((await http(t.baseUrl, 'POST', '/billing/verify', { token: parent, body: { reference: a } })).body).toMatchObject({ status: 'pending', active: false });
    verifyResult = { status: 'failed' };
    expect((await http(t.baseUrl, 'POST', '/billing/verify', { token: parent, body: { reference: a } })).body).toMatchObject({ status: 'failed', active: false });
  });

  it('does not let a parent verify someone else’s payment', async () => {
    const { reference } = (await checkout()).body;
    const other = (await registerParent(t.baseUrl, 'other@example.com')).accessToken;
    expect((await http(t.baseUrl, 'POST', '/billing/verify', { token: other, body: { reference } })).status).toBe(404);
    expect((await http(t.baseUrl, 'POST', '/billing/verify', { token: parent, body: { reference: 'nonsense' } })).status).toBe(400);
  });

  it('adds a renewal to the time already left', async () => {
    const a = (await checkout()).body.reference;
    await webhook(success(a));
    const first = new Date((await status()).body.currentPeriodEnd).getTime();
    const b = (await checkout()).body.reference;
    await webhook(success(b, { id: 556 }));
    const second = new Date((await status()).body.currentPeriodEnd).getTime();
    expect((second - first) / 86_400_000).toBeGreaterThan(29.9);
  });

  it('records payments in the audit log without card or phone details', async () => {
    const { reference } = (await checkout()).body;
    await webhook(success(reference));
    const { rows } = await t.db.query(`select action, meta from audit_log where action like 'billing.%' order by id`);
    expect(rows.map((r: any) => r.action)).toEqual(['billing.checkout_started', 'billing.payment_succeeded']);
    expect(JSON.stringify(rows)).not.toMatch(/\d{9,}/);
  });
});

describe('billing switched off', () => {
  it('answers 503 for checkout and rejects every webhook when no Paystack key is set', async () => {
    delete process.env.PAYSTACK_SECRET_KEY;
    process.env.BILLING_PLANS = JSON.stringify(PLANS);
    const t = await createTestApp();
    try {
      await resetDb(t.db);
      const parent = (await registerParent(t.baseUrl)).accessToken;
      expect((await http(t.baseUrl, 'GET', '/billing/plans', { token: parent })).body.enabled).toBe(false);
      expect((await http(t.baseUrl, 'POST', '/billing/checkout', { token: parent, body: { planId: 'family-monthly' } })).status).toBe(503);
      const raw = JSON.stringify({ event: 'charge.success', data: { reference: 'dl_x', status: 'success', amount: 1, currency: 'GHS' } });
      const res = await fetch(`${t.baseUrl}/billing/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-paystack-signature': createHmac('sha512', '').update(raw).digest('hex') }, body: raw });
      expect(res.status).toBe(401);
    } finally {
      await t.close();
      delete process.env.BILLING_PLANS;
    }
  });
});
