// Parent, school admin and teacher flows in a real browser. Needs the API and web app running (see offline.mjs).
// Usage: node e2e/schools.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const web = 'http://localhost:3000';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const run = Date.now();
const PW = 'correct-horse-battery';
const browser = await chromium.launch();

async function person(role, name) {
  const page = await (await browser.newContext()).newPage();
  page.on('dialog', (d) => d.accept());
  await page.goto(web + '/signin');
  await page.click('[data-testid=to-signup]');
  await page.selectOption('[data-testid=role-select]', role);
  await page.fill('input:not([type=email]):not([type=password]):not(select)', name);
  await page.fill('input[type=email]', `${role}-${run}@example.com`);
  await page.fill('input[type=password]', PW);
  await page.click('button:has-text("Create account")');
  return page;
}

const admin = await person('school_admin', 'Head Teacher');
await admin.fill('[data-testid=school-name]', 'Sunrise Academy');
await admin.click('[data-testid=create-school]');
await admin.waitForSelector('text=Sunrise Academy');
check(true, 'school admin registers a school');

const teacher = await person('teacher', 'Mr Mensah');
await teacher.waitForSelector('text=Join a school first');
check(true, 'a new teacher is told to ask the school admin');

await admin.fill('[data-testid=teacher-email]', `teacher-${run}@example.com`);
await admin.click('[data-testid=add-teacher]');
await admin.waitForSelector('text=Mr Mensah');
check(true, 'admin adds the teacher by email');

await teacher.reload();
await teacher.waitForSelector('[data-testid=class-name]');
await teacher.fill('[data-testid=class-name]', 'Basic 6 Coding');
await teacher.click('[data-testid=create-class]');
await teacher.click('[data-testid="open-class-Basic 6 Coding"]');
const code = await teacher.textContent('[data-testid=class-code]');
check(/^[A-Z2-9]{8}$/.test(code), `teacher gets a class code (${code})`);

const parent = await person('parent', 'Ama Parent');
await parent.fill('[data-testid=child-name]', 'Kojo');
await parent.fill('[data-testid=child-username]', `kojo_${run}`);
await parent.fill('[data-testid=child-password]', 'sunshine1');
await parent.click('[data-testid=add-child]');
await parent.waitForSelector(`[data-testid=child-kojo_${run}]`);
check(true, 'parent adds a child');

await parent.fill(`[data-testid=code-kojo_${run}]`, code);
await parent.click('button:has-text("Look up class")');
await parent.waitForSelector('text=Basic 6 Coding');
check((await parent.textContent('body')).includes('has not checked this school'), 'parent sees who runs the class and a warning for unverified schools');
await parent.click('[data-testid=confirm-join]');
await parent.waitForSelector('text=joined Basic 6 Coding');
check(true, 'parent agrees and the child joins the class');

await teacher.click('button:has-text("Back to classes")');
await teacher.click('[data-testid="open-class-Basic 6 Coding"]');
await teacher.waitForSelector('[data-testid=progress-table]');
const table = await teacher.textContent('[data-testid=progress-table]');
check(table.includes('Kojo') && !table.includes(`kojo_${run}`), 'teacher sees the child by name, not by login');

const student = await (await browser.newContext()).newPage();
await student.goto(web + '/signin');
await student.fill('input[autocomplete=username]', `kojo_${run}`);
await student.fill('input[type=password]', 'sunshine1');
await student.click('button:has-text("Sign in")');
await student.waitForSelector('[data-testid=net-status]');
check(true, 'the child signs in and sees the learner screen');

await parent.click(`[data-testid=child-kojo_${run}] button:has-text("Remove")`);
await parent.waitForSelector('text=left Basic 6 Coding');
await teacher.reload();
await teacher.click('[data-testid="open-class-Basic 6 Coding"]');
await teacher.waitForSelector('text=No students yet');
check(true, 'when the parent removes the child, the teacher stops seeing them');

await browser.close();
console.log('ALL PASSED');
