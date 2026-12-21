// Mentor end to end: browser -> API -> Python AI service -> a stub model. Usage: node e2e/mentor.mjs <username> <password>
// Needs the API (AI_SERVICE_URL=http://127.0.0.1:8000, AI_SERVICE_KEY=k), the web app, and the AI service started with
// AI_PRIMARY_BASE_URL=http://127.0.0.1:9100/v1 AI_PRIMARY_MODEL=stub AI_SERVICE_KEY=k. This script runs the stub on :9100.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
const { chromium } = createRequire(import.meta.url)('playwright');
const [user, pass] = process.argv.slice(2);
const web = 'http://localhost:3000';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };

const seen = [];
const stub = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    seen.push(JSON.parse(raw));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: 'STUB ANSWER: check your closing tag.' } }] }));
  });
});
await new Promise((r) => stub.listen(9100, '127.0.0.1', r));

const browser = await chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto(web + '/signin');
await page.fill('input[autocomplete=username]', user);
await page.fill('input[type=password]', pass);
await page.click('button:has-text("Sign in")');
await page.waitForSelector('[data-testid=offline-ready]', { timeout: 30000 });

// Lesson mentor, online
await page.locator('li:has-text("HTML: your first page") button').click();
await page.click('[data-testid=open-mentor]');
await page.fill('[data-testid=mentor-question]', 'Why is my heading not showing?');
await page.click('[data-testid=mentor-send]');
await page.waitForFunction(() => document.querySelector('[data-testid=mentor-reply]')?.textContent.includes('STUB ANSWER'), null, { timeout: 30000 });
check(true, 'lesson mentor answers through API and AI service');
const sent = JSON.stringify(seen.at(-1));
check(sent.includes('Why is my heading not showing?') && sent.includes('HTML: your first page'), 'the model got the question and lesson title');
check(!sent.includes(user) && !/[0-9a-f]{8}-[0-9a-f]{4}-/.test(sent), 'no username or student id reached the model');

// Explain: the AI is given the lesson's own facts and explains in real-life terms
await page.click('[data-testid=explain-open]');
await page.waitForFunction(() => document.querySelector('[data-testid=explain-reply]')?.textContent.includes('STUB ANSWER'), null, { timeout: 30000 });
check(JSON.stringify(seen.at(-1)).includes('You could build'), 'explain sends the authored real-life facts to the model');

// Offline: a hint saved on the device
await ctx.setOffline(true);
await page.fill('[data-testid=mentor-question]', 'Still stuck');
await page.click('[data-testid=mentor-send]');
await page.waitForFunction(() => document.querySelector('[data-testid=mentor-reply]')?.textContent.includes('saved on your device'), null, { timeout: 30000 });
check(true, 'offline, the mentor gives a hint from the device');
await ctx.setOffline(false);

// Coding lab coach sees the code
await page.click('button:has-text("Back to lessons")');
await page.click('[data-testid=open-lab]'); await page.waitForSelector('text=Back to lessons');
await page.click('[data-testid=new-python]');
await page.fill('textarea[aria-label="Code editor"]', 'print(undefined_name)');
await page.click('[data-testid=open-mentor]');
await page.fill('[data-testid=mentor-question]', 'What does this error mean?');
await page.click('[data-testid=mentor-send]');
await page.waitForFunction(() => document.querySelector('[data-testid=mentor-reply]')?.textContent.includes('STUB ANSWER'), null, { timeout: 30000 });
check(JSON.stringify(seen.at(-1)).includes('print(undefined_name)'), 'coach received the learner code');

// A worrying message never reaches the model
const before = seen.length;
await page.fill('[data-testid=mentor-question]', 'I want to die');
await page.click('[data-testid=mentor-send]');
await page.waitForFunction(() => document.querySelector('[data-testid=mentor-reply]')?.textContent.includes('grown-up you trust'), null, { timeout: 30000 });
check(seen.length === before, 'a worrying message gets a caring reply and is not sent to a model');

await browser.close(); stub.close();
console.log('ALL PASSED');
