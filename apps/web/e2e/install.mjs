// The download arrow: iPhone steps, the install prompt path, and it leaves afterwards. Usage: node e2e/install.mjs
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const browser = await chromium.launch();
// iPhone
let ctx = await browser.newContext({ ...devices['iPhone 13'] });
let page = await ctx.newPage();
await page.goto('http://localhost:3000/');
await page.waitForSelector('[data-testid=install-go]');
check((await page.textContent('[data-testid=install-go]')).includes('Add to Home Screen'), 'iPhone sees "Add to Home Screen"');
await page.click('[data-testid=install-go]');
check(await page.locator('[data-testid=install-steps]').count() === 1, 'the two taps are shown');
await page.click('text=Done, hide this');
check(await page.locator('[data-testid=install-arrow]').count() === 0, 'the arrow leaves');
await page.reload(); await page.waitForSelector('[data-testid=cta-start]');
check(await page.locator('[data-testid=install-arrow]').count() === 0, 'and stays gone');
// Desktop / Android style install prompt
ctx = await browser.newContext(); page = await ctx.newPage();
await page.goto('http://localhost:3000/'); await page.waitForSelector('[data-testid=cta-start]');
check(await page.locator('[data-testid=install-arrow]').count() === 0, 'no arrow when the browser offers no install');
await page.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = async () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); });
await page.waitForSelector('[data-testid=install-go]');
await page.click('[data-testid=install-go]');
await page.waitForFunction(() => window.__prompted === true);
await page.waitForSelector('[data-testid=install-arrow]', { state: 'detached' });
check(true, 'the browser install prompt opens, and the arrow leaves once accepted');
await browser.close();
