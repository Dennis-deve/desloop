// Staff roster, settings (payee), staff gating, legal pages and clubs page in a real browser. Usage: node e2e/staff.mjs <suffix>
// Needs API :3001, web :3000, and admin boss<suffix>@example.com promoted with make-admin.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const S = process.argv[2];
const web = 'http://localhost:3000', api = 'http://localhost:3001', PW = 'correct-horse-battery';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const j = async (method, path, body, token) => { const r = await fetch(api + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const reg = (email, name, role = 'adult_learner') => j('POST', '/auth/register', { email, username: 'u' + Math.random().toString(36).slice(2, 10), phone: '02' + String(Math.random()).slice(2, 10), password: PW, displayName: name, role, ...(role === 'adult_learner' ? { confirmAdult: true } : {}) });
const modEmail = `mod${S}@example.com`, plainEmail = `plain${S}@example.com`;
await reg(modEmail, 'Mo Derator'); await reg(plainEmail, 'Plain Person');

const browser = await chromium.launch();
async function signIn(email) {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(web + '/signin');
  await page.fill('input[autocomplete=username]', email); await page.fill('input[type=password]', PW);
  await page.click('button:has-text("Sign in")'); await page.waitForURL('**/learn**', { timeout: 20000 }).catch(() => {});
  return page;
}

// Legal pages are public and marked as drafts
const anon = await (await browser.newContext()).newPage();
for (const [path, word] of [['/privacy', 'Privacy policy'], ['/terms', 'Terms of use']]) {
  await anon.goto(web + path);
  await anon.waitForSelector('main.page *', { timeout: 10000 });
  const t = await anon.innerText('body');
  check(t.includes(word) && t.includes('Draft'), `${path} shows and says it is a draft`);
}
await anon.goto(web + '/signup');
await anon.waitForSelector('main.page *', { timeout: 10000 });
check((await anon.innerText('body')).includes('privacy policy'), 'sign-up links to the terms and privacy policy');

// An ordinary adult cannot use the staff console
const plain = await signIn(plainEmail);
await plain.goto(web + '/staff');
await plain.waitForTimeout(2500);
check(!(await plain.locator('[data-testid=roster]').count()) && !(await plain.locator('[data-testid=tab-roster]').count()), 'an ordinary adult sees no roster');

// Admin appoints a moderator in the browser
const admin = await signIn(`boss${S}@example.com`);
await admin.goto(web + '/staff');
await admin.click('[data-testid=tab-roster]');
await admin.fill('[data-testid=staff-email]', modEmail);
await admin.selectOption('[data-testid=staff-role]', 'moderator');
await admin.click('[data-testid=staff-appoint]');
await admin.waitForSelector('text=Mo Derator');
check(true, 'admin appoints a named moderator');
check((await admin.innerText('[data-testid=roster]')).includes('two-step OFF'), 'the roster shows that two-step sign-in is off');

// The moderator now gets the console but not the roster
const mod = await signIn(modEmail);
await mod.goto(web + '/staff');
await mod.waitForSelector('[data-testid=tab-cases]');
check((await mod.locator('[data-testid=tab-roster]').count()) === 0, 'a moderator cannot see the roster');

// Settings: payee details are saved and only the last four show
await plain.goto(web + '/settings');
await plain.waitForSelector('[data-testid=payee]');
await plain.fill('[data-testid=p-name]', 'Plain Person');
await plain.fill('[data-testid=p-tax]', 'GHA-123456789-0');
await plain.selectOption('[data-testid=p-method]', 'mobile_money');
await plain.fill('[data-testid=p-provider]', 'MTN');
await plain.fill('[data-testid=p-account]', '0241234567');
await plain.click('[data-testid=p-save]');
await plain.waitForSelector('[data-testid=payee-saved]');
const saved = await plain.innerText('[data-testid=payee-saved]');
check(saved.includes('4567') && !saved.includes('0241234567'), 'payout details save and show only the last four digits');

// Clubs page loads (module is off by default, so the page says so politely)
await plain.goto(web + '/clubs'); await plain.waitForTimeout(2500);
check(!(await plain.innerText('body')).includes('Application error'), 'the clubs page does not crash');
await browser.close();
console.log('ALL PASSED');
