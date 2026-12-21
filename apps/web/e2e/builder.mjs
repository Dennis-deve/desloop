// Web Builder and AI Studio in a real browser. Usage: node e2e/builder.mjs <child-username> <password>
// Needs the usual servers. This script runs a stand-in model on :9100.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
const { chromium } = createRequire(import.meta.url)('playwright');
const [user, pass] = process.argv.slice(2);
const web = 'http://localhost:3000';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };

const seen = [];
const stub = createServer((req, res) => {
  let raw = ''; req.on('data', (c) => (raw += c));
  req.on('end', () => { seen.push(JSON.parse(raw || '{}')); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content: 'Akwaaba! Here is a joke for you.' } }] })); });
});
await new Promise((r) => stub.listen(9100, '127.0.0.1', r));

const browser = await chromium.launch();
const ctx = await browser.newContext({ acceptDownloads: true });
const page = await ctx.newPage();
await page.goto(web + '/signin');
await page.fill('input[autocomplete=username]', user);
await page.fill('input[type=password]', pass);
await page.click('button:has-text("Sign in")');
await page.waitForSelector('[data-testid=open-builder]:not([disabled])');

// Web builder
await page.click('[data-testid=open-builder]'); await page.waitForSelector('text=Back to lessons');
await page.click('[data-testid=new-site-about]');
const frame = () => page.frameLocator('[data-testid=site-preview]');
await frame().locator('h1').waitFor();
check((await frame().locator('h1').textContent()).includes('Hi, I am Ama'), 'template renders in the live preview');
await frame().locator('#hello').click();
check((await frame().locator('#message').textContent()).includes('Akwaaba'), 'the JavaScript in the page works');

await page.click('[data-testid=tab-HTML]');
await page.fill('textarea[aria-label="HTML code"]', '<h1>Kofi was here</h1><script>nothing(</script>');
await frame().locator('h1', { hasText: 'Kofi was here' }).waitFor();
check(true, 'editing updates the preview');
await page.fill('textarea[aria-label="HTML code"]', '<h1>Kofi was here</h1>');
await page.click('[data-testid=tab-JavaScript]');
await page.fill('textarea[aria-label="JavaScript code"]', "console.log('hello from my page'); undefinedFunction();");
await page.waitForFunction(() => document.querySelector('[data-testid=site-log]')?.textContent.includes('hello from my page'), null, { timeout: 10000 });
check((await page.textContent('[data-testid=site-log]')).includes('hello from my page'), 'console.log from the page shows under the preview');
check((await page.textContent('[data-testid=site-log]')).includes('Error'), 'mistakes show up as readable errors');
await page.fill('textarea[aria-label="JavaScript code"]', '');

// A tag in CSS must not be able to break out of the page frame
await page.click('[data-testid=tab-CSS]');
await page.fill('textarea[aria-label="CSS code"]', 'h1 { color: red; } </style><h2 id="escaped">oops</h2>');
await page.waitForTimeout(800);
check(await frame().locator('#escaped').count() === 0, 'CSS cannot close the style tag and inject markup');

await page.click('[data-testid=tab-HTML]');
await page.fill('input[aria-label="Site name"]', 'Kofi page');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=site-download]')]);
check(dl.suggestedFilename() === 'Kofi-page.html', 'download gives a single html file');
await page.waitForSelector('text=Saved on this device');
await page.click('button:has-text("Save and go back")');
check((await page.textContent('[data-testid=site-list]')).includes('Kofi page'), 'the site is in My sites');

// Offline: the builder keeps working
await ctx.setOffline(true);
await page.locator('[data-testid=site-list] button:has-text("Open")').first().click();
await frame().locator('h1').waitFor();
check(true, 'a saved site opens with no internet');
await page.click('button:has-text("Save and go back")');
await ctx.setOffline(false);

// The coding lab must not list or overwrite sites
await page.click('button:has-text("Back to lessons")');
await page.click('[data-testid=open-lab]'); await page.waitForSelector('text=Back to lessons');
check(!(await page.textContent('[data-testid=project-list]')).includes('Kofi page'), 'the coding lab does not list Web Builder sites');
await page.click('button:has-text("Back to lessons")');

// AI Studio
await page.click('[data-testid=open-ai-studio]'); await page.waitForSelector('text=Back to lessons');
await page.fill('[data-testid=persona]', 'You are a funny market trader.');
await page.fill('[data-testid=ai-message]', 'Tell me a joke');
await page.click('[data-testid=ai-send]');
await page.waitForSelector('[data-testid=ai-reply]');
check((await page.textContent('[data-testid=ai-reply]')).includes('Akwaaba'), 'the helper answers');
const sent = JSON.stringify(seen.at(-1));
check(sent.includes('funny market trader') && sent.includes('Tell me a joke'), "the learner's instructions and message reach the model");
check(!sent.includes(user), 'the username is never sent to the model');
await ctx.setOffline(true);
await page.fill('[data-testid=ai-message]', 'Hello again');
await page.click('[data-testid=ai-send]');
await page.waitForSelector('text=needs the internet');
check(true, 'offline, AI Studio says plainly that it needs the internet');

await browser.close(); stub.close();
console.log('ALL PASSED');
