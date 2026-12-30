// A learner reaches the practical step, saves a project in-app, then a showcase page is shared. Usage: node e2e/practical.mjs <fresh-adult-email>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const email = process.argv[2];
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
await page.goto('http://localhost:3000/signup');
await page.selectOption('[data-testid=role-select]', 'adult_learner');
await page.fill('label:has-text("Your name") input', 'Kojo Mensah');
await page.fill('[data-testid=reg-username]', 'u' + Date.now().toString(36)); await page.fill('[data-testid=reg-phone]', '02' + String(Date.now()).slice(-8)); await page.fill('input[type=email]', email);
await page.fill('input[autocomplete=new-password]', 'correct-horse-battery');
await page.check('[data-testid=confirm-adult]');
await page.click('button:has-text("Create account")');
await page.waitForSelector('[data-testid=open-careers]:not([disabled])', { timeout: 20000 });

// Read the lesson from the API so the script knows how to pass each step.
const tok = await page.evaluate(() => { for (const k of Object.keys(localStorage)) { try { const v = JSON.parse(localStorage[k]); if (v.accessToken) return v.accessToken; } catch {} } return null; })
  ?? await page.evaluate(() => { for (const k of Object.keys(sessionStorage)) { try { const v = JSON.parse(sessionStorage[k]); if (v.accessToken) return v.accessToken; } catch {} } return null; });
const lesson = await (await fetch('http://localhost:3001/content/lessons/html-intro', { headers: { authorization: `Bearer ${tok}` } })).json();
check(lesson.steps.some((s) => s.type === 'practical'), 'the first lesson has a practical step');

await page.click('li.lesson >> nth=0 >> button');
for (const s of lesson.steps) {
  if (s.type === 'practical') break;
  await page.waitForSelector('main.page *');
  if (s.type === 'try') { await page.fill('textarea[aria-label="Your code"]', s.mustContain.join('\n')); await page.click('button:has-text("Check my code")'); }
  if (s.type === 'quiz') await page.click(`.card button >> text="${s.choices[s.answer]}"`);
  await page.click('section.card button:has-text("Next")');
}
await page.waitForSelector('[data-testid=practical]');
check(await page.locator('[data-testid=pick-github]').count() === 1 && await page.locator('[data-testid=pick-inapp]').count() === 1, 'adult sees GitHub and the built-in editor');
check((await page.locator('[data-testid=practical] ol li').count()) >= 3, 'how-to steps for this project in this tool are shown');
await page.click('[data-testid=pick-github]');
check(await page.locator('[data-testid=open-tool]').getAttribute('href') === 'https://github.com/new', 'Open GitHub goes to "new repository"');
await page.click('[data-testid=pick-inapp]');
await page.fill('textarea[aria-label="Your code"]', '<h1>About me</h1><p>Hello from Kojo</p>');
await page.fill('input[placeholder]', 'My about page');
await page.click('[data-testid=save-project]');
await page.waitForSelector('[data-testid=project-saved]');
check(true, 'the in-app project saved');

await page.goto('http://localhost:3000/projects');
await page.waitForSelector('[data-testid=my-projects]');
check(await page.locator('[data-testid=project]').count() === 1, 'it shows under My projects');
await page.click('[data-testid=share-box] input[type=checkbox]');
await page.waitForSelector('[data-testid=share-link]');
const link = await page.inputValue('[data-testid=share-link]');
const pub = await (await browser.newContext()).newPage();
await pub.goto(link);
await pub.waitForSelector('[data-testid=showcase]');
check((await pub.textContent('h1')).includes('Kojo'), 'the public page shows the adult first name');
check(await pub.locator('[data-testid=project]').count() === 1, 'the public page lists the project');
check((await (await fetch(link)).headers.get('x-robots-tag'))?.includes('noindex'), 'the public page is noindex');
await browser.close();
