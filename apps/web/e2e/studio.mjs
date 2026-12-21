// Content studio end to end: admin drafts a lesson with the AI (stub model), reviews, approves, and a child sees it.
// Usage: node e2e/studio.mjs <admin-email> <child-username> <child-password>. The admin must already be promoted
// (npm run make-admin). Needs the same servers as mentor.mjs. This script runs the stub model on :9100.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
const { chromium } = createRequire(import.meta.url)('playwright');
const [email, kid, kidPass] = process.argv.slice(2);
const web = 'http://localhost:3000';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };

const lesson = {
  title: 'Links between pages', track: 'html', minutes: 8,
  realLife: { whatItIs: 'A link is a word you tap to jump to another page.', whatItDoes: 'It takes you to a new page without typing an address.', whereUsed: ['Online shops', 'School websites'], youCouldBuild: 'A page of links to your favourite games.' },
  steps: [
    { type: 'read', title: 'What is a link?', body: 'A link takes you to another page.', why: 'Every website you use is joined to others by links.' },
    { type: 'try', title: 'Make a link', instructions: 'Write an a tag with href.', starter: '<a>Hi</a>', mustContain: ['<a', 'href'], why: 'Shops use links to move you from the shelf to the checkout.' },
    { type: 'quiz', question: 'Which tag makes a link?', choices: ['a', 'p'], answer: 0, explain: 'The a tag makes links.' },
  ],
};
const stub = createServer((req, res) => {
  req.on('data', () => {}); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: '```json\n' + JSON.stringify(lesson) + '\n```' } }] }));
  });
});
await new Promise((r) => stub.listen(9100, '127.0.0.1', r));

const browser = await chromium.launch();
const a = await (await browser.newContext()).newPage();
await a.goto(web + '/signin');
await a.fill('input[type=email], input[autocomplete=username]', email);
await a.fill('input[type=password]', 'correct-horse-battery');
await a.click('button:has-text("Sign in")');
await a.waitForSelector('text=Content studio');
await a.fill('input[placeholder^="e.g."]', 'Making links between pages');
await a.click('button:has-text("Draft lesson")');
await a.waitForSelector('text=Review: Links between pages');
check(true, 'AI draft opened for review');
check((await a.textContent('body')).includes('Why: Every website'), 'review shows the why on each step');
await a.click('button:has-text("Submit for review")');
await a.waitForSelector('button:has-text("Approve and publish")');
await a.click('button:has-text("Approve and publish")');
await a.waitForSelector('text=Published.');
check(true, 'approved and published');

const k = await (await browser.newContext()).newPage();
await k.goto(web + '/signin');
await k.fill('input[autocomplete=username]', kid);
await k.fill('input[type=password]', kidPass);
await k.click('button:has-text("Sign in")');
await k.waitForSelector('text=Links between pages', { timeout: 20000 });
check(true, 'the child sees the new lesson in the catalog');
check(await k.locator('[data-testid=achievements]').count() === 1, 'the child sees XP and badges while that branch is on');

// Admin switches the branch off; the child's app hides it after a reload.
await a.click('[data-testid=module-gamification] button');
await a.waitForSelector('text=XP, levels and badges is now off');
check((await a.textContent('[data-testid=module-social] button')).trim() === 'Off', 'Social, where people meet, starts switched off until an admin turns it on');
check(!(await a.textContent('[data-testid=module-social]')).includes('Not built yet'), 'and it is built, so it can be switched on');
await k.waitForTimeout(16000); // the server refreshes its settings every 15 seconds
await k.reload();
await k.waitForSelector('[data-testid=net-status]');
await k.waitForTimeout(1500);
check(await k.locator('[data-testid=achievements]').count() === 0, 'the child no longer sees XP and badges once it is off');
await a.click('[data-testid=module-gamification] button');
await a.waitForSelector('text=XP, levels and badges is now on');
await browser.close(); stub.close();
console.log('ALL PASSED');
