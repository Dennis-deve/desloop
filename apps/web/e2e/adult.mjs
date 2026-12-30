// Landing page, adult sign-up and the adult experience. Usage: node e2e/adult.mjs <unique-email>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const email = process.argv[2];
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const browser = await chromium.launch();
const ctx = await browser.newContext({ acceptDownloads: true });
const page = await ctx.newPage();
await page.goto('http://localhost:3000/');

// Landing and its own pages
await page.waitForSelector('text=Everything in one place');
check(await page.locator('.sitelinks a').count() === 6, 'the front page links to its own pages');
await page.goto('http://localhost:3000/how-it-works'); await page.waitForSelector('text=The desloop loop');
check(await page.locator('.steps li').count() === 5, 'the desloop loop shows five steps');
await page.goto('http://localhost:3000/who-its-for'); await page.waitForSelector('.band');
check(await page.locator('.band').count() === 3, 'three audiences are shown');
await page.goto('http://localhost:3000/labs'); await page.waitForSelector('.status.live');
check(await page.locator('.status.live').count() >= 10 && await page.locator('.status.soon').count() >= 1, 'labs show Live now and In development');
await page.goto('http://localhost:3000/');
check(await page.locator('img[src="/brand/logo-dark.png"]').count() >= 1, 'the logo is shown');
const text = await page.locator('body').textContent();
check(!text.includes('DesLoop'), 'the name is written "desloop" everywhere');

// Adult sign-up: must confirm 18+
await page.click('[data-testid=cta-start]');
await page.waitForURL('**/signup');
await page.selectOption('[data-testid=role-select]', 'adult_learner');
await page.fill('input[autocomplete=name], label:has-text("Your name") input', 'Kojo');
await page.fill('[data-testid=reg-username]', 'u' + Date.now().toString(36)); await page.fill('[data-testid=reg-phone]', '02' + String(Date.now()).slice(-8)); await page.fill('input[type=email]', email);
await page.fill('input[autocomplete=new-password]', 'correct-horse-battery');
check(await page.locator('button:has-text("Create account")').isDisabled(), 'sign-up is blocked until 18+ is confirmed');
await page.check('[data-testid=confirm-adult]');
await page.click('button:has-text("Create account")');
await page.waitForSelector('[data-testid=open-careers]:not([disabled])', { timeout: 20000 });
check(true, 'an adult can sign up and reaches the learner home');
check(await page.evaluate(() => document.body.classList.contains('adult')), 'adult layout is on');

// Adult Careers: contact details allowed, experience section
await page.click('[data-testid=open-careers]'); await page.waitForSelector('text=Back to lessons');
await page.fill('[data-testid=cv-name]', 'Kojo');
await page.fill('[data-testid=cv-contact]', 'kojo@example.com, 0244 123 456');
check(await page.locator('[data-testid=cv-privacy]').count() === 0, 'adults are not warned off their own contact details');
await page.click('[data-testid=cv-add-experience]');
check(await page.locator('[data-testid=cv-add-experience]').count() === 1, 'adults get an experience section');
await page.click('text=← Back to lessons');

// Adult Data lab has business samples
await page.click('[data-testid=open-data]'); await page.waitForSelector('text=Back to lessons');
check(await page.locator('[data-testid=sample-sales]').count() === 1, 'adults get business practice data');
await page.click('text=← Back to lessons');

// Creator studio
await page.click('[data-testid=open-creator]'); await page.waitForSelector('text=Back to lessons');
check(await page.locator('[data-testid=new-piece-announce]').count() === 1, 'adults can write business announcements');
await page.click('[data-testid=new-piece-post]');
await page.fill('[data-testid=piece-title]', 'Sale');
await page.fill('[data-testid=piece-post]', 'Fresh bread every morning at the market.');
check((await page.locator('[data-testid=piece-checklist]').textContent()).includes('✅ It fits'), 'checklist ticks when the post fits');
await page.fill('[data-testid=piece-post]', 'a'.repeat(300));
check((await page.locator('[data-testid=piece-checklist]').textContent()).includes('⬜ It fits'), 'checklist warns when the post is too long');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=piece-download]')]);
check(dl.suggestedFilename().endsWith('.txt'), 'writing downloads');
await page.click('text=Save and go back');
check((await page.locator('[data-testid=piece-list]').textContent()).includes('Sale'), 'saved in My writing');
await page.click('text=← Back to lessons'); await page.click('[data-testid=open-lab]'); await page.waitForSelector('text=Back to lessons');
check(!(await page.locator('body').textContent()).includes('Sale'), 'the coding lab does not list writing');
await page.click('text=← Back to lessons');
await page.click('[data-testid=open-cyber-range]'); await page.waitForSelector('text=Back to lessons');
check(await page.locator('[data-testid=cyber-pledge]').count() === 1, 'adults also make the ethics promise');
await page.click('[data-testid=cyber-agree]');
check(await page.locator('[data-testid=cyber-code]').count() === 1, 'adults get the secure-code review');
await page.click('[data-testid=cyber-code]');
await page.click('[data-testid=code-opt-right]');
check((await page.locator('body').textContent()).includes('Correct.'), 'a code review answer is marked');
await browser.close(); console.log('ALL PASSED');
