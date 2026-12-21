// Separate pages, redirects, public pages and the referral link. Usage: node e2e/pages.mjs <suffix>
// Needs boss<suffix>@example.com already promoted with make-admin.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const S = process.argv[2];
const web = 'http://localhost:3000', api = 'http://localhost:3001', PW = 'correct-horse-battery';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const j = async (method, path, body, token) => { const r = await fetch(api + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const admin = (await j('POST', '/auth/login', { identifier: `boss${S}@example.com`, password: PW })).body.accessToken;
await j('PUT', '/studio/modules/referrals', { enabled: true }, admin);
await j('POST', '/auth/register', { email: `fam${S}@example.com`, password: PW, displayName: 'Efua Parent', role: 'parent' });
const par = (await j('POST', '/auth/login', { identifier: `fam${S}@example.com`, password: PW })).body.accessToken;
await j('POST', '/children', { displayName: 'Yaw Kid', username: `yaw${S}`, password: 'kidpass1', ageBand: '13-17' }, par);
await new Promise((r) => setTimeout(r, 16000)); // modules are re-read every 15 seconds

const browser = await chromium.launch();
const fresh = async () => (await browser.newContext()).newPage();
async function signIn(page, id, pw) {
  await page.goto(web + '/signin');
  await page.fill('input[autocomplete=username]', id);
  await page.fill('input[type=password]', pw);
  await page.click('button:has-text("Sign in")');
}

// Signed out
let p = await fresh();
await p.goto(web + '/learn');
await p.waitForURL('**/signin');
check(true, 'a signed-out visitor to /learn is sent to /signin');
await p.goto(web + '/');
await p.waitForSelector('[data-testid=cta-start]');
check((await p.locator('input[type=password]').count()) === 0, 'the front page is a front page, with no sign-in form on it');
for (const [path, word] of [['/safety', 'How desloop keeps children safe'], ['/community-rules', 'Community rules'], ['/referral-terms', 'not guaranteed income']]) {
  await p.goto(web + path);
  check((await p.textContent('body')).includes(word), `${path} is its own page`);
}

// A parent lands on their own page and cannot open the student's
p = await fresh();
await signIn(p, `fam${S}@example.com`, PW);
await p.waitForURL('**/parent');
check(true, 'a parent signs in and lands on /parent');
await p.goto(web + '/learn');
await p.waitForURL('**/parent');
check(true, "opening /learn with a parent account goes back to the parent's own page");
await p.waitForSelector('[data-testid=open-refer]');
check(true, 'the parent sees Earn by sharing');

// A student: labs have their own addresses and the back button works
const kid = await fresh();
await signIn(kid, `yaw${S}`, 'kidpass1');
await kid.waitForURL('**/learn');
await kid.waitForSelector('[data-testid=open-lab]');
await kid.click('[data-testid=open-lab]');
await kid.waitForURL('**/learn/coding');
check(true, 'the coding lab opens at /learn/coding');
await kid.goBack();
await kid.waitForURL(/\/learn$/);
await kid.waitForSelector('[data-testid=open-lab]');
check(true, 'the back button returns to /learn');
await kid.goto(web + '/learn/coding');
await kid.waitForSelector('text=Coding lab');
check(true, 'a lab address can be opened directly');
await kid.goto(web + '/learn/careers-does-not-exist');
await kid.waitForSelector('[data-testid=open-lab]');
check(true, 'an unknown lab address shows the lesson list, not an error');

// Referral link
const a = await fresh();
await j('POST', '/auth/register', { email: `sharer${S}@example.com`, password: PW, displayName: 'Esi Teacher', role: 'teacher' });
await signIn(a, `sharer${S}@example.com`, PW);
await a.waitForURL('**/teacher');
await a.goto(web + '/refer');
await a.waitForSelector('[data-testid=refer-agree]');
await a.check('[data-testid=refer-agree]');
await a.click('[data-testid=refer-join]');
await a.waitForSelector('[data-testid=refer-link]');
const link = await a.textContent('[data-testid=refer-link]');
check(/\/signup\?ref=[A-Z0-9]{8}$/.test(link), 'a teacher gets a personal link');
const b = await fresh();
await b.goto(link);
await b.waitForSelector('[data-testid=ref-note]');
await b.selectOption('[data-testid=role-select]', 'parent');
await b.fill('input:not([type=email]):not([type=password]):not(select)', 'Kwame Friend');
await b.fill('input[type=email]', `friend${S}@example.com`);
await b.fill('input[type=password]', PW);
await b.click('button:has-text("Create account")');
await b.waitForURL('**/parent');
await a.reload();
await a.waitForSelector('[data-testid=refer-stats]');
check((await a.textContent('[data-testid=refer-stats]')).includes('1 signed up'), 'the sharer sees that one person signed up through the link');
console.log('ALL PASSED');
await browser.close();
