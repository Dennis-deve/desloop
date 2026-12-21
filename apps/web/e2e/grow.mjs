// Social, Marketplace and Ventures in a real browser. Usage: node e2e/grow.mjs <suffix>
// Needs: API on :3001, web on :3000, and an admin account boss<suffix>@example.com already promoted with make-admin.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const S = process.argv[2];
const web = 'http://localhost:3000', api = 'http://localhost:3001', PW = 'correct-horse-battery';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const j = async (method, path, body, token) => { const r = await fetch(api + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const login = async (id, pw = PW) => (await j('POST', '/auth/login', { identifier: id, password: pw })).body.accessToken;

// Setup through the API: an admin switches the three branches on, a family with a child and a teen, three adults.
const admin = await login(`boss${S}@example.com`);
for (const k of ['social', 'marketplace', 'ventures']) await j('PUT', `/studio/modules/${k}`, { enabled: true }, admin);
await j('POST', '/auth/register', { email: `fam${S}@example.com`, password: PW, displayName: 'Efua Parent', role: 'parent' });
const par = await login(`fam${S}@example.com`);
await j('POST', '/children', { displayName: 'Yaw Kid', username: `yaw${S}`, password: 'kidpass1', ageBand: '7-12' }, par);
await j('POST', '/children', { displayName: 'Ama Teen', username: `ama${S}`, password: 'kidpass1', ageBand: '13-17' }, par);
for (const n of ['seller', 'buyer', 'mentor']) await j('POST', '/auth/register', { email: `${n}${S}@example.com`, password: PW, displayName: `${n} Person`, role: 'adult_learner', confirmAdult: true });
await new Promise((r) => setTimeout(r, 16000)); // the server re-reads which branches are on every 15 seconds

const browser = await chromium.launch();
async function as(id, pw = PW) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept('spam'));
  await page.goto(web + '/signin');
  await page.fill('input[autocomplete=username]', id);
  await page.fill('input[type=password]', pw);
  await page.click('button:has-text("Sign in")');
  return page;
}
const text = (p, sel) => p.locator(sel).first().textContent();

// A parent switches Social on for each child
const p = await as(`fam${S}@example.com`);
await p.waitForSelector('[data-testid=social-toggle]');
check((await p.locator('[data-testid=social-toggle]').count()) === 2, 'the parent sees a Social switch for each child');
check((await text(p, '[data-testid=social-toggle]')).trim() === 'Off', 'Social starts off for a child');
const kid0 = await as(`yaw${S}`, 'kidpass1');
await kid0.waitForSelector('[data-testid=open-social]');
await kid0.click('[data-testid=open-social]'); await kid0.waitForSelector('text=Back to lessons');
await kid0.waitForSelector('p[role=alert]');
check((await text(kid0, 'p[role=alert]')).includes('parent'), 'before the parent agrees, the child is told to ask their parent');
for (let i = 0; i < 2; i++) await p.locator('[data-testid=social-toggle]').nth(i).click();
await p.waitForFunction(() => [...document.querySelectorAll('[data-testid=social-toggle]')].every((b) => b.textContent.trim() === 'On'));
check(true, 'the parent switches Social on for both children');

// A 7-12 child: list only
const kid = await as(`yaw${S}`, 'kidpass1');
await kid.waitForSelector('[data-testid=open-social]');
await kid.click('[data-testid=open-social]'); await kid.waitForSelector('text=Back to lessons');
await kid.click('[data-testid=community-kids-builders]');
await kid.waitForSelector('[data-testid=phrases]');
check((await kid.locator('textarea').count()) === 0, 'a 7 to 12 child has no free-text box');
check((await kid.locator('[data-testid=community-teens-code]').count()) === 0, "and cannot see another age group's spaces");
await kid.click('[data-testid=phrase-0]');
await kid.waitForSelector('[data-testid=post]');
check((await text(kid, '[data-testid=post]')).includes('Yaw'), 'a phrase post appears with a first name only');
check(!(await text(kid, '[data-testid=post]')).includes('Kid'), 'the surname is never shown');
check((await kid.locator('[data-testid=open-marketplace]').count()) === 0 && (await kid.locator('[data-testid=open-ventures]').count()) === 0, 'a child does not see the Marketplace or Ventures');

// A teen: free text is screened and then pre-moderated
const teen = await as(`ama${S}`, 'kidpass1');
await teen.waitForSelector('[data-testid=open-social]');
await teen.click('[data-testid=open-social]'); await teen.waitForSelector('text=Back to lessons');
await teen.click('[data-testid=community-teens-code]');
await teen.fill('[data-testid=social-text]', 'mail me at ama@example.com');
await teen.click('[data-testid=social-send]');
await teen.waitForSelector('p[role=alert]');
check((await text(teen, 'p[role=alert]')).includes('email address'), 'contact details are refused: ' + (await text(teen, 'p[role=alert]')));
await teen.fill('[data-testid=social-text]', 'i want to die');
await teen.click('[data-testid=social-send]');
await teen.waitForFunction(() => document.querySelector('p[role=alert]')?.textContent.includes('grown-up you trust'));
check(true, 'a worrying message gets a caring answer and is not posted');
await teen.fill('[data-testid=social-text]', `Has anyone built a quiz game ${S} in JavaScript?`);
await teen.click('[data-testid=social-send]');
await teen.waitForSelector(`[data-testid=post]:has-text("quiz game ${S}")`);
check((await text(teen, `[data-testid=post]:has-text("quiz game ${S}")`)).includes('waiting to be checked'), 'a teen post waits for a person to check it');

// The admin sees it in the review queue and approves it
const boss = await as(`boss${S}@example.com`);
await boss.waitForSelector(`li:has-text("quiz game ${S}") [data-testid=post-approve]`);
check((await text(boss, '[data-testid=review-posts]')).includes(`quiz game ${S}`), 'the admin sees the post in the review queue');
await boss.click(`li:has-text("quiz game ${S}") [data-testid=post-approve]`);
await boss.waitForSelector(`li:has-text("quiz game ${S}")`, { state: 'detached' });
await teen.reload(); await teen.waitForSelector('text=Back to lessons'); await teen.click('[data-testid=community-teens-code]');
await teen.waitForSelector(`[data-testid=post]:has-text("quiz game ${S}")`);
check(!(await text(teen, `[data-testid=post]:has-text("quiz game ${S}")`)).includes('waiting'), 'after approval the post is no longer marked as waiting');

// Marketplace: adult only
const seller = await as(`seller${S}@example.com`);
await seller.waitForSelector('[data-testid=open-marketplace]');
await seller.click('[data-testid=open-marketplace]'); await seller.waitForSelector('text=Back to lessons');
await seller.fill('[data-testid=legal-name]', 'Seller Person');
await seller.check('[data-testid=seller-18]');
await seller.click('[data-testid=seller-apply]');
await seller.waitForSelector('[data-testid=seller-pending]');
check(true, 'an adult can apply to sell, and is told it is pending');
await boss.reload(); await boss.waitForSelector('[data-testid=seller-verify]');
await boss.click('[data-testid=seller-verify]');
await boss.waitForFunction(() => !document.querySelector('[data-testid=seller-verify]'));
await seller.reload(); await seller.waitForSelector('text=Back to lessons');
await seller.waitForSelector('[data-testid=l-title]');
await seller.fill('[data-testid=l-title]', 'Bakery landing page');
await seller.fill('[data-testid=l-desc]', 'A clean one-page site for a small bakery.');
await seller.fill('[data-testid=l-content]', '<h1>Fresh bread</h1>');
await seller.click('[data-testid=l-submit]');
await seller.waitForSelector('[data-testid=my-listings]');
check((await text(seller, '[data-testid=my-listings]')).includes('pending'), 'a new listing is pending review');
await boss.reload(); await boss.waitForSelector('[data-testid=listing-approve]');
await boss.click('[data-testid=listing-approve]');
await boss.waitForFunction(() => !document.querySelector('[data-testid=listing-approve]'));
const buyer = await as(`buyer${S}@example.com`);
await buyer.waitForSelector('[data-testid=open-marketplace]');
await buyer.click('[data-testid=open-marketplace]'); await buyer.waitForSelector('text=Back to lessons');
await buyer.waitForSelector('[data-testid=listing]');
check((await text(buyer, '[data-testid=listing]')).includes('Buyer may use it for themselves'), 'the buyer sees the licence in plain words');
await buyer.click('[data-testid=get]');
await buyer.waitForSelector('[data-testid=download]');
const [dl] = await Promise.all([buyer.waitForEvent('download'), buyer.click('[data-testid=download]')]);
check(dl.suggestedFilename().endsWith('.json'), 'the buyer can download what they got');

// Ventures
await seller.goto('http://localhost:3000/learn/ventures'); await seller.waitForSelector('text=Back to lessons');
await seller.fill('[data-testid=v-name]', 'Seller Bakes');
await seller.fill('[data-testid=v-pitch]', 'Fresh bread delivered before work every day.');
await seller.check('[data-testid=ready-problem]');
await seller.click('[data-testid=v-save]');
await seller.waitForSelector('p[role=status]');
const mentor = await as(`mentor${S}@example.com`);
await mentor.waitForSelector('[data-testid=open-ventures]');
await mentor.click('[data-testid=open-ventures]'); await mentor.waitForSelector('text=Back to lessons');
await mentor.fill('[data-testid=m-exp]', 'Pricing and first customers');
await mentor.fill('[data-testid=m-conf]', 'None');
await mentor.locator('input[type=checkbox]').last().check();
await mentor.click('[data-testid=m-apply]');
await mentor.waitForSelector('[data-testid=mentor-status]');
await boss.reload(); await boss.waitForSelector('[data-testid=mentor-vet]');
await boss.click('[data-testid=mentor-vet]');
await boss.waitForFunction(() => !document.querySelector('[data-testid=mentor-vet]'));
await seller.reload(); await seller.waitForSelector('text=Back to lessons');
await seller.waitForSelector('[data-testid=intro-ask]');
check((await text(seller, '[data-testid=mentors]')).includes('Conflicts of interest: None'), 'mentors are shown with their conflicts of interest');
await seller.click('[data-testid=intro-ask]');
await seller.fill('[data-testid=intro-msg]', 'Could you look at my pricing?');
await seller.click('[data-testid=intro-send]');
await seller.waitForSelector('[data-testid=intros-sent]');
await mentor.reload(); await mentor.waitForSelector('text=Back to lessons');
await mentor.waitForSelector('[data-testid=intro-accept]');
await mentor.click('[data-testid=intro-accept]');
await mentor.waitForFunction(() => document.querySelector('[data-testid=intros-received]')?.textContent.includes('accepted'));
check(!(await text(mentor, '[data-testid=intros-received]')).includes('@'), 'the mentor does not get an email address unless the founder agreed');

console.log('ALL PASSED');
await browser.close();
