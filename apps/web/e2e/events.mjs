// Events module and the Showcase look in a real browser. Usage: node e2e/events.mjs <suffix>
// Needs API :3001, web :3000, admin boss<suffix>@example.com promoted with make-admin.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const S = process.argv[2];
const web = 'http://localhost:3000', api = 'http://localhost:3001', PW = 'correct-horse-battery';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const j = async (method, path, body, token) => { const r = await fetch(api + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const adminTok = (await j('POST', '/auth/login', { identifier: `boss${S}@example.com`, password: PW })).body.accessToken;
const browser = await chromium.launch();

// Off by default: no banner, no page content
const anon = await (await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 })).newPage();
await anon.goto(web); await anon.waitForTimeout(1500);
check((await anon.locator('[data-testid=event-banner]').count()) === 0, 'no event banner while the module is off');

// Admin switches it on and creates an event in the browser
await j('PUT', '/studio/modules/events', { enabled: true }, adminTok);
await new Promise((r) => setTimeout(r, 16000)); // modules reload every 15 s
const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 }); const admin = await ctx.newPage();
await admin.goto(web + '/signin'); await admin.fill('input[autocomplete=username]', `boss${S}@example.com`); await admin.fill('input[type=password]', PW); await admin.click('button:has-text("Sign in")'); await admin.waitForTimeout(3000);
await admin.goto(web + '/staff'); await admin.click('[data-testid=tab-events]');
const when = new Date(Date.now() + 5 * 864e5 + 3 * 36e5); const pad = (n) => String(n).padStart(2, '0');
await admin.fill('[data-testid=evn-title]', `Business Masterclass ${S}`);
await admin.fill('[data-testid=evn-date]', `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}T${pad(when.getHours())}:00`);
await admin.fill('[data-testid=evn-pname]', 'Masterclass only'); await admin.fill('[data-testid=evn-price]', '300');
await admin.click('[data-testid=evn-save]'); await admin.waitForSelector('text=Event saved as a draft');
check(true, 'admin creates an event');
await admin.click('button:has-text("Publish")'); await admin.waitForSelector('button:has-text("Unpublish")');
check(true, 'admin publishes it');

// Public: banner, page, registration, feedback
await anon.reload(); await anon.waitForSelector('[data-testid=event-banner]');
check(true, 'the landing page shows the event banner');
await anon.goto(web + '/events'); await anon.waitForSelector('[data-testid=countdown]');
check((await anon.locator('[data-testid=package]').count()) === 1, 'the event page shows the countdown and package');
await anon.selectOption('[data-testid=ev-package] >> nth=0', { index: 1 });
await anon.fill('[data-testid=ev-name]', 'Ama Owusu'); await anon.fill('[data-testid=ev-phone]', '0244000000');
await anon.click('[data-testid=ev-register]'); await anon.waitForSelector('text=You are registered');
check(true, 'a visitor registers without an account');
await anon.click('[aria-label="4 stars"]'); await anon.fill('[data-testid=ev-fb-text]', 'Looking forward to it');
await anon.click('[data-testid=ev-fb-send]'); await anon.waitForSelector('text=Thank you for your feedback');
check(true, 'a visitor sends star feedback');

// Showcase look toggles and is remembered
const bgClassic = await anon.evaluate(() => getComputedStyle(document.body).backgroundColor);
await anon.goto(web); await anon.click('[data-testid=look-toggle]');
check((await anon.evaluate(() => document.documentElement.dataset.look)) === 'showcase', 'the Showcase look switches on');
await anon.reload(); await anon.waitForTimeout(800);
check((await anon.evaluate(() => document.documentElement.dataset.look)) === 'showcase', 'and is remembered after a reload');
await anon.screenshot({ path: '/home/claude/shots/6-showcase-landing.png' });
await anon.goto(web + '/events'); await anon.waitForSelector('[data-testid=countdown]'); await anon.screenshot({ path: '/home/claude/shots/7-showcase-event.png', fullPage: true });
await admin.goto(web + '/staff'); await admin.click('[data-testid=tab-events]'); await admin.click('button:has-text("Registrations")'); await admin.waitForSelector('text=Ama Owusu');
check(true, 'admin sees the registration');
await browser.close();
console.log('ALL PASSED');
