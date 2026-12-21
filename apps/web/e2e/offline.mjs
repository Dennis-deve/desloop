// Airplane-mode check in a real browser. Needs the API on :3001 (CORS_ORIGINS=http://localhost:3000) and `next start` on :3000.
// Usage: node e2e/offline.mjs <username> <password>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [user, pass] = process.argv.slice(2);
const web = 'http://localhost:3000';
const fail = (m) => { console.error('FAIL:', m); process.exit(1); };
const check = (c, m) => { if (!c) fail(m); console.log('ok  ', m); };
const status = (p) => p.textContent('[data-testid=net-status]');

async function signIn(page) {
  await page.goto(web + '/signin');
  await page.fill('input[autocomplete=username]', user);
  await page.fill('input[type=password]', pass);
  await page.click('button:has-text("Sign in")');
}

const browser = await chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
await signIn(page);
await page.waitForSelector('[data-testid=offline-ready]', { timeout: 20000 });
check(true, 'signed in and every lesson saved for offline use');

await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForSelector('[data-testid=net-status]');

await ctx.setOffline(true);
await page.reload();
await page.waitForSelector('[data-testid=progress-html-intro]');
check(true, 'app and lesson list open with no connection');

// Finish the first lesson offline.
await page.locator('li:has-text("HTML: your first page") button').click();
const next = () => page.click('button:has-text("Next")');
await next(); // read
await page.fill('textarea', '<h1>Hello</h1>');
await page.click('button:has-text("Check my code")');
await page.waitForSelector('text=Well done');
await next();
await page.click('button:text-is("<p>")');
await page.waitForSelector('text=Correct');
await next();
await page.fill('textarea', '<h1>Hello</h1><p>I am Ama</p>');
await page.click('button:has-text("Check my code")');
await page.waitForSelector('text=Well done');
await next();
await page.click('button:text-is("Not this one")').catch(() => {});
await page.click('button:text-is("Ends the paragraph")');
await page.waitForSelector('text=Correct');
await page.click('button:has-text("Finish")');
await page.waitForSelector('[data-testid=lesson-done]');
check((await page.textContent('[data-testid=reallife-facts]')).includes('You could build'), 'completion screen shows the real-life facts offline');
await page.click('[data-testid=explain-open]');
await page.waitForSelector('[data-testid=explain-reply]');
check((await page.textContent('[data-testid=explain-reply]')).includes('What it is:'), 'offline explain falls back to the lesson text');
await page.click('[data-testid=back-to-lessons]');
await page.waitForSelector('[data-testid=progress-html-intro]');
const ptxt = await page.textContent('[data-testid=progress-html-intro]'); console.log('progress text:', ptxt);
check(ptxt.includes('Completed'), 'lesson finished offline');
check(/[1-9]\d* change/.test(await status(page)), 'results are queued while offline');

await page.reload();
await page.waitForSelector('[data-testid=progress-html-intro]');
check((await page.textContent('[data-testid=progress-html-intro]')).includes('Completed'), 'progress survives a reload while offline');

await ctx.setOffline(false);
await page.evaluate(() => window.dispatchEvent(new Event('online')));
await page.waitForFunction(() => document.querySelector('[data-testid=net-status]').textContent.includes('0 changes'), null, { timeout: 15000 });
check(true, 'queue empties after reconnecting');

const page2 = await (await browser.newContext()).newPage();
await signIn(page2);
await page2.waitForFunction(() => document.querySelector('[data-testid=progress-html-intro]')?.textContent.includes('Completed'), null, { timeout: 15000 });
check(true, 'second device sees the finished lesson');
await browser.close();
console.log('ALL PASSED');
