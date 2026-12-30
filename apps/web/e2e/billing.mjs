// Payment journey in a real browser against a stand-in Paystack on :9200. Usage: node e2e/billing.mjs
// Start the API with: PAYSTACK_SECRET_KEY=sk_test_stub PAYSTACK_BASE_URL=http://127.0.0.1:9200
//   BILLING_CALLBACK_URL=http://localhost:3000/billing/return
//   BILLING_PLANS='[{"id":"family-monthly","name":"Family monthly","amountMinor":3000,"currency":"GHS","intervalDays":30}]'
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const web = 'http://localhost:3000', api = 'http://localhost:3001', SECRET = 'sk_test_stub';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };

const txs = new Map();
const stub = createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const url = new URL(req.url, 'http://x');
  if (req.url === '/transaction/initialize') {
    const b = JSON.parse(raw); txs.set(b.reference, b);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ status: true, data: { authorization_url: `http://127.0.0.1:9200/pay/${b.reference}`, reference: b.reference } }));
  } else if (url.pathname.startsWith('/transaction/verify/')) {
    const ref = url.pathname.split('/').pop(); const b = txs.get(ref);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ status: true, data: { id: 42, reference: ref, status: 'success', amount: b.amount, currency: b.currency } }));
  } else if (url.pathname.startsWith('/pay/')) {
    // The "customer approves on their phone" moment: Paystack tells the API, then sends the customer back.
    const ref = url.pathname.split('/').pop(); const b = txs.get(ref);
    const body = JSON.stringify({ event: 'charge.success', data: { id: 42, reference: ref, status: 'success', amount: b.amount, currency: b.currency } });
    await fetch(`${api}/billing/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-paystack-signature': createHmac('sha512', SECRET).update(body).digest('hex') }, body });
    res.statusCode = 302; res.setHeader('location', `${b.callback_url}?trxref=${ref}&reference=${ref}`); res.end();
  } else { res.statusCode = 404; res.end(); }
});
await new Promise((r) => stub.listen(9200, '127.0.0.1', r));

const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
await page.goto(web + '/signin');
await page.click('[data-testid=to-signup]');
await page.fill('label:has-text("Your name") input', 'Ama Parent'); await page.fill('[data-testid=reg-username]', 'ama' + Date.now().toString(36)); await page.fill('[data-testid=reg-phone]', '02' + String(Date.now()).slice(-8));
await page.fill('input[type=email]', `pay-${Date.now()}@example.com`);
await page.fill('input[type=password]', 'correct-horse-battery');
await page.click('button:has-text("Create account")');
await page.waitForSelector('[data-testid=plan-inactive]');
check((await page.textContent('body')).includes('GHS 30.00'), 'parent sees the plan and price from the server');

await page.click('[data-testid=subscribe-family-monthly]');
await page.waitForSelector('[data-testid=billing-success]', { timeout: 30000 });
check(page.url().includes('/billing/return?'), 'after paying, Paystack sends the parent back to the return page');
check(true, 'the return page confirms the payment');
check(txs.size === 1 && [...txs.values()][0].channels.includes('mobile_money'), 'mobile money was offered at checkout');

await page.click('text=Back to your dashboard');
await page.waitForSelector('[data-testid=plan-active]');
check(true, 'the dashboard now shows the plan as active');
await browser.close(); stub.close();
console.log('ALL PASSED');
