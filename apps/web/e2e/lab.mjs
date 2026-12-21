// Coding lab in airplane mode. Same setup as offline.mjs. Usage: node e2e/lab.mjs <username> <password>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [user, pass] = process.argv.slice(2);
const web = 'http://localhost:3000';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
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
await page.waitForSelector('[data-testid=python-ready]', { timeout: 60000 });
check(true, 'Python engine saved for offline use');
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForSelector('[data-testid=open-lab]');

await ctx.setOffline(true);
await page.reload();
await page.waitForSelector('[data-testid=open-lab]');
await page.waitForFunction(() => !document.querySelector('[data-testid=open-lab]').disabled);
await page.click('[data-testid=open-lab]'); await page.waitForSelector('text=Back to lessons');

// Python
await page.click('[data-testid=new-python]');
await page.fill('textarea[aria-label="Code editor"]', 'total = sum(range(5))\nprint("total is", total)');
await page.click('button:has-text("Run")');
await page.waitForFunction(() => document.querySelector('[data-testid=output]').textContent.includes('total is 10'), null, { timeout: 60000 });
check(true, 'Python runs with no connection');

await page.fill('textarea[aria-label="Code editor"]', 'print(undefined_name)');
await page.click('button:has-text("Run")');
await page.waitForFunction(() => document.querySelector('[data-testid=output]').textContent.includes('NameError'), null, { timeout: 30000 });
check(true, 'a Python mistake shows a readable error');

await page.fill('textarea[aria-label="Code editor"]', 'while True:\n    pass');
await page.click('button:has-text("Run")');
await page.waitForFunction(() => document.querySelector('[data-testid=output]').textContent.includes('too long'), null, { timeout: 60000 });
check(true, 'an endless loop is stopped');

await page.fill('textarea[aria-label="Code editor"]', 'print("still alive")');
await page.click('button:has-text("Run")');
await page.waitForFunction(() => document.querySelector('[data-testid=output]').textContent.includes('still alive'), null, { timeout: 60000 });
check(true, 'Python works again after a stopped program');

// JavaScript
await page.click('button:has-text("Save and go back")');
await page.click('[data-testid=new-javascript]');
await page.fill('textarea[aria-label="Code editor"]', 'console.log(2 + 3);');
await page.click('button:has-text("Run")');
await page.waitForFunction(() => document.querySelector('[data-testid=output]').textContent.includes('5'));
check(true, 'JavaScript runs in the sandbox');

// Projects survive a reload offline
await page.click('button:has-text("Save and go back")');
await page.reload(); // the lab has its own address, so it opens again straight away
await page.waitForSelector('text=Back to lessons');
await page.waitForFunction(() => document.querySelectorAll('[data-testid=project-list] li').length === 2, null, { timeout: 30000 });
check(true, 'both projects survive a reload while offline');

// Reconnect and sync to a second device
await page.click('button:has-text("Back to lessons")');
await ctx.setOffline(false);
await page.evaluate(() => window.dispatchEvent(new Event('online')));
await page.waitForFunction(() => document.querySelector('[data-testid=net-status]')?.textContent.includes('0 changes'), null, { timeout: 20000 }).catch(async (e) => { console.log('DBG', page.url(), await page.evaluate(() => document.querySelector('[data-testid=net-status]')?.textContent)); throw e; });
check(true, 'projects sync after reconnecting');

const page2 = await (await browser.newContext()).newPage();
await signIn(page2);
await page2.waitForFunction(() => !document.querySelector('[data-testid=open-lab]')?.disabled, null, { timeout: 20000 });
await page2.click('[data-testid=open-lab]'); await page2.waitForSelector('text=Back to lessons');
await page2.waitForFunction(() => document.querySelectorAll('[data-testid=project-list] li').length === 2, null, { timeout: 60000 });
check(true, 'second device sees both projects');
await browser.close();
console.log('ALL PASSED');
