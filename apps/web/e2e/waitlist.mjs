import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const API = 'http://localhost:3001'; const email = `wl${Date.now()}@example.com`; const pw = 'Str0ng!Passw0rd#1';
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true })).newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
// public: parent joins
await p.goto('http://localhost:3000/waitlist'); await p.waitForSelector('[data-testid=join-form]');
await p.click('[data-testid=join-submit]'); console.log('consent error:', await p.locator('[data-testid=join-error]').innerText());
await p.fill('[data-testid=join-name]', 'Ama Mensah'); await p.fill('[data-testid=join-email]', 'ama@example.com'); await p.check('[data-testid=join-consent]');
await p.click('[data-testid=join-submit]'); await p.waitForSelector('[data-testid=join-done]'); console.log('parent joined');
// team application
await p.goto('http://localhost:3000/join-team'); await p.fill('[data-testid=join-name]', 'Kofi Boateng'); await p.fill('[data-testid=join-email]', 'kofi@example.com'); await p.selectOption('[data-testid=join-role]', { index: 1 }); await p.check('[data-testid=join-consent]');
await p.click('[data-testid=join-submit]'); await p.waitForSelector('[data-testid=join-done]'); console.log('team applied');
await p.goto('http://localhost:3000/invest'); await p.fill('[data-testid=join-name]', 'Esi Owusu'); await p.fill('[data-testid=join-email]', 'esi@example.com'); await p.check('[data-testid=join-consent]'); await p.click('[data-testid=join-submit]'); await p.waitForSelector('[data-testid=join-done]'); console.log('investor wrote');
await p.goto('http://localhost:3000/'); await p.waitForSelector('footer.sitefoot'); await p.locator('footer.sitefoot').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/footer-desktop.png' });
await p.setViewportSize({ width: 390, height: 800 }); await p.locator('footer.sitefoot').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/footer-mobile.png' });
await p.setViewportSize({ width: 1200, height: 900 });
// admin
await fetch(`${API}/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pw, displayName: 'WL Admin', role: 'parent' }) });
execSync(`psql -h 127.0.0.1 -p 5433 -U postgres -d desloop_e2e -c "update users set role='platform_admin' where lower(email)='${email}'"`, { env: { ...process.env, PGPASSWORD: 'postgres' } });
await p.goto('http://localhost:3000/signin'); await p.fill('input[autocomplete=username]', email); await p.fill('input[type=password]', pw);
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/signin')), p.click('button:has-text("Sign in")')]);
await p.goto('http://localhost:3000/admin#people'); await p.waitForSelector('[data-testid=wl-table]');
console.log('stats:', await p.locator('[data-testid=wl-stats]').innerText());
await p.selectOption('[data-testid=wl-kind]', 'team'); await p.waitForTimeout(600); console.log('team rows:', await p.locator('[data-testid=wl-table] tbody tr').count());
await p.locator('[data-testid=wl-table] select[aria-label^="Stage"]').first().selectOption('interview'); await p.waitForTimeout(500);
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid=wl-csv]')]); const f = '/tmp/wl.csv'; await dl.saveAs(f);
console.log('csv:', execSync(`head -c 400 ${f}`).toString().split('\n').length, 'lines');
await p.locator('[data-testid=wl-stats]').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/wl-admin.png' });
console.log('page errors:', errs.filter((e) => !/favicon|manifest/i.test(e)).slice(0, 5));
await b.close();
