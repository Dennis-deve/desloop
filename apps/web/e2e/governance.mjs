import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const API = 'http://localhost:3001', WEB = 'http://localhost:3000', PW = 'Sup3r-secret-pass!';
const s = Date.now();
const psql = (q) => execSync(`psql -h 127.0.0.1 -p 5433 -U postgres desloop_e2e -tAc "${q}"`).toString().trim();
const post = async (path, body, token) => (await (await fetch(`${API}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json());
const reg = (email, role, name, extra = {}) => post('/auth/register', { email, username: 'u' + Math.random().toString(36).slice(2, 10), phone: '02' + String(Math.random()).slice(2, 10), password: PW, displayName: name, role, ...extra });
const adminEmail = `gadm${s}@example.com`, kojoEmail = `kojo${s}@example.com`, headEmail = `head${s}@example.com`;
await reg(adminEmail, 'parent', 'Gina Admin'); psql(`update users set role='platform_admin' where email='${adminEmail}'`);
const kojo = await reg(kojoEmail, 'adult_learner', `Kojo ${s}`, { confirmAdult: true });
const head = await reg(headEmail, 'school_admin', 'Head Teacher');
await post('/schools', { name: `Sunrise ${s}` }, head.accessToken);
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1200, height: 1000 } });
const errs = []; const login = async (email) => { const p = await (await b.newContext({ viewport: { width: 1200, height: 1000 } })).newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(`${WEB}/signin`); await p.fill('input[autocomplete=username]', email); await p.fill('input[type=password]', PW); await p.click('button:has-text("Sign in")'); await p.waitForURL(/admin|learn|parent|school|teacher|home/, { timeout: 20000 }); return p; };
// 1. Kojo asks to be deleted from Settings
const k = await login(kojoEmail); await k.goto(`${WEB}/settings`); await k.waitForSelector('[data-testid=del-go]', { timeout: 20000 });
await k.fill('input[type=password]', PW); await k.fill('[data-testid=del-confirm]', 'DELETE'); await k.click('[data-testid=del-go]');
await k.waitForSelector('[data-testid=del-status]'); console.log('user sees request status: 1');
// 2. The head teacher sees the waiting notice
const h = await login(headEmail); await h.waitForSelector('[data-testid=school-pending]', { timeout: 20000 }); console.log('school sees waiting notice: 1');
// 3. Admin works the queues
const a = await login(adminEmail); await a.goto(`${WEB}/admin#people`); await a.waitForSelector('[data-testid=del-row]', { timeout: 20000 });
await a.locator('[data-testid=del-row]', { hasText: `Kojo ${s}` }).locator('button:has-text("Approve")').click(); await a.waitForSelector('text=Approved. It will be erased in 7 days');
console.log('deletion approved:', psql(`select d.status from deletion_requests d join users u on u.id=d.user_id where u.email='${kojoEmail}'`));
await a.click('[data-testid=admin-tab-schools]'); await a.selectOption('[data-testid=school-filter]', 'pending'); await a.waitForSelector('[data-testid=school-row]');
await a.locator('[data-testid=school-row]', { hasText: `Sunrise ${s}` }).locator('input[type=number]').fill('40');
await a.locator('[data-testid=school-row]', { hasText: `Sunrise ${s}` }).locator('[data-testid=school-approve]').click(); await a.waitForSelector('text=School approved');
console.log('school:', psql(`select status||' '||seat_limit from schools where name='Sunrise ${s}'`));
await a.click('[data-testid=admin-tab-content]'); await a.waitForSelector('[data-testid=ai-today]'); await a.fill('[data-testid=ai-childDaily]', '5'); await a.click('[data-testid=ai-save]'); await a.waitForSelector('text=Saved.');
console.log('ai limits:', psql(`select value->>'childDaily' from platform_settings where key='ai_limits'`));
await a.click('[data-testid=ai-kill]'); a.once('dialog', (d) => d.accept());
await a.locator('[data-testid=ai-today]').scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/governance.png' });
// 4. The head teacher can now add pupils (page reloads without the waiting note)
await h.reload(); await h.waitForSelector('text=Your school has 40 pupil seats', { timeout: 20000 }); console.log('school sees seats: 1');
console.log('errors:', JSON.stringify(errs)); await b.close();
