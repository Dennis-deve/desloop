// Theme switch, language, learning path, reminders, tools and olympiads pages. Usage: node e2e/newfeatures.mjs <admin-email> (a platform admin) <fresh-adult-email>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [adminEmail, adultEmail] = process.argv.slice(2);
const API = 'http://localhost:3001', PW = 'correct-horse-battery';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const j = async (m, p, t, b) => (await fetch(API + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const admin = (await j('POST', '/auth/login', null, { identifier: adminEmail, password: PW })).accessToken;
for (const k of ['integrations', 'olympiads', 'server-languages']) await fetch(`${API}/studio/modules/${k}`, { method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${admin}` }, body: JSON.stringify({ enabled: true }) });
await new Promise((r) => setTimeout(r, 16000)); // modules reload every 15 s
await j('POST', '/olympiads', admin, { title: 'Grown-ups Olympiad', division: 'adult', opensAt: new Date(Date.now() - 36e5).toISOString(), closesAt: new Date(Date.now() + 36e5).toISOString(), minutes: 10, published: true, questions: [0, 1, 2].map((i) => ({ prompt: `Q${i}?`, choices: ['a', 'b', 'c'], answer: i })) });

const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
await page.goto('http://localhost:3000/');
await page.waitForSelector('[data-testid=cta-start]');
// theme: auto -> light -> dark
await page.click('[data-testid=theme-toggle]');
check(await page.evaluate(() => document.documentElement.dataset.theme) === 'light', 'theme toggle gives the original light look');
const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
await page.click('[data-testid=theme-toggle]');
const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
check(lightBg !== darkBg, 'light and dark look different');
await page.reload(); await page.waitForSelector('[data-testid=cta-start]');
check(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'the choice is remembered');
// language
await page.selectOption('[data-testid=lang-picker]', 'fr');
check((await page.locator('[data-testid=cta-start]').textContent()).includes('Commencer'), 'French shows on the landing page');
await page.selectOption('[data-testid=lang-picker]', 'en');
// sign up an adult
await page.goto('http://localhost:3000/signup');
await page.selectOption('[data-testid=role-select]', 'adult_learner');
await page.fill('label:has-text("Your name") input', 'Ama');
await page.fill('input[type=email]', adultEmail);
await page.fill('input[autocomplete=new-password]', PW);
await page.check('[data-testid=confirm-adult]');
await page.click('button:has-text("Create account")');
await page.waitForURL('**/learn', { timeout: 20000 });
await page.waitForSelector('[data-testid=path-panel]', { timeout: 20000 });
check(await page.locator('[data-testid=path-panel]').textContent().then((t) => /web/i.test(t)), 'the learning path shows the first course');
// reminders
await page.goto('http://localhost:3000/settings');
await page.waitForSelector('[data-testid=reminders]');
await page.waitForSelector('[data-testid=grownup-channels]');
await page.click('[data-testid=pref-sms]');
await page.fill('[data-testid=pref-phone]', '+233201234567');
await page.click('[data-testid=reminders] h2');
await page.waitForTimeout(800);
await page.reload(); await page.waitForSelector('[data-testid=pref-phone]');
check(await page.inputValue('[data-testid=pref-phone]') === '+233201234567', 'email and text settings are saved');
// tools
await page.goto('http://localhost:3000/tools');
await page.waitForSelector('[data-testid=tools] [data-testid=tool-github]');
check(await page.locator('[data-testid=tool-tryhackme]').count() === 1, 'an adult sees the security practice tools');
check(await page.locator('[data-testid=github-export]').count() === 1 && await page.locator('[data-testid=server-runner]').count() === 1, 'Save to GitHub and the code runner are shown');
// olympiads
await page.goto('http://localhost:3000/olympiads');
await page.waitForSelector('[data-testid=oly-open]');
await page.click('[data-testid=oly-start]');
await page.waitForSelector('[data-testid=oly-run]');
for (let i = 0; i < 3; i++) await page.locator(`input[name=q${i}]`).nth(i).check();
await page.click('[data-testid=oly-submit]');
await page.waitForSelector('[data-testid=oly-result]');
check((await page.locator('[data-testid=oly-result]').textContent()).includes('3 / 3'), 'olympiad scored on the server');
check(errors.length === 0, `no console errors${errors.length ? ': ' + errors[0] : ''}`);
await browser.close();
