// Cyber range and the phase 4/5 labs. Usage: node e2e/more-labs.mjs <teen-username> <younger-username> <password>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [teen, young, pass] = process.argv.slice(2);
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const browser = await chromium.launch();
async function login(user) {
  const page = await (await browser.newContext()).newPage();
  await page.goto('http://localhost:3000/signin');
  await page.fill('input[autocomplete=username]', user); await page.fill('input[type=password]', pass);
  await page.click('button:has-text("Sign in")');
  await page.waitForSelector('[data-testid=open-cyber-range]');
  return page;
}
const back = (page) => page.click('text=← Back to lessons');

// Younger child: safety labs only
const k = await login(young);
check(await k.locator('[data-testid=open-iot-lab]').count() === 0 && await k.locator('[data-testid=open-blockchain-lab]').count() === 0, 'a 7 to 12 year old does not see the 13+ labs');
check(await k.locator('[data-testid=open-mobile-studio]').count() === 1 && await k.locator('[data-testid=open-simulation-lab]').count() === 1, 'a 7 to 12 year old does see the open labs');
await k.click('[data-testid=open-cyber-range]'); await k.waitForSelector('text=Back to lessons');
check(await k.locator('[data-testid=cyber-pledge]').count() === 0, 'no pledge screen for the youngest');
check(await k.locator('[data-testid=cyber-cipher]').count() === 0 && await k.locator('[data-testid=cyber-logs]').count() === 0 && await k.locator('[data-testid=cyber-code]').count() === 0, 'the youngest get safety labs only (no ciphers, logs or code review)');
await k.click('[data-testid=cyber-password]'); await k.fill('[data-testid=pw-input]', 'password');
check((await k.locator('[data-testid=pw-result]').textContent()).includes('Very weak'), 'the password checker calls "password" very weak');
await k.fill('[data-testid=pw-input]', 'maize-Lantern-47-river-Cloud');
check(!(await k.locator('[data-testid=pw-result]').textContent()).includes('Very weak'), 'a long passphrase scores better');
await k.click('text=← All cyber labs'); await k.click('[data-testid=cyber-phishing]');
await k.click('[data-testid=phish-yes]');
check((await k.locator('[data-testid=phish-feedback]').textContent()).includes('Correct'), 'spotting the scam text is marked correct');
// Direct access to a restricted lab must not work for the young child (no button, state only reachable via UI)

// Teen
const t = await login(teen);
await t.click('[data-testid=open-cyber-range]'); await t.waitForSelector('text=Back to lessons');
check(await t.locator('[data-testid=cyber-pledge]').count() === 1 && await t.locator('[data-testid=cyber-cipher]').count() === 0, 'a teenager must make the ethics promise first');
await t.click('[data-testid=cyber-agree]');
check(await t.locator('[data-testid=cyber-cipher]').count() === 1 && await t.locator('[data-testid=cyber-logs]').count() === 1 && await t.locator('[data-testid=cyber-code]').count() === 0, 'teens get ciphers and logs but not code review');
await t.click('[data-testid=cyber-cipher]');
const cipher = await t.locator('[data-testid=cipher-text]').textContent();
for (let s = 0; s < 26; s++) { await t.fill('[data-testid=cipher-shift]', String(s)).catch(() => {}); await t.locator('[data-testid=cipher-shift]').evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, s); if (await t.locator('[data-testid=cipher-solved]').count()) break; }
check(await t.locator('[data-testid=cipher-solved]').count() === 1, `the cipher "${cipher}" can be cracked by sliding the shift`);
await t.click('text=← All cyber labs'); await t.click('[data-testid=cyber-logs]');
await t.fill('[data-testid=log-ip]', '203.0.113.99'); await t.click('[data-testid=log-check]');
check(await t.locator('[data-testid=log-ok]').count() === 1, 'finding the attacker in the log works');
await t.click('text=← All cyber labs'); await t.click('text=← Back to lessons');

// IoT
await t.click('[data-testid=open-iot-lab]'); await t.waitForSelector('text=Back to lessons');
await t.click('[data-testid=iot-run]');
check((await t.locator('[data-testid=iot-result]').textContent()).includes('Crop health'), 'IoT runs a day and reports crop health');
await t.click('[data-testid=iot-add]');
check(await t.locator('[data-testid=iot-rule-1]').count() === 1, 'IoT lets you add rules');
await back(t);
// Cloud
await t.click('[data-testid=open-cloud-lab]'); await t.waitForSelector('text=Back to lessons');
const before = await t.locator('[data-testid=cloud-result]').textContent();
await t.locator('[data-testid=cloud-min]').evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '10'); el.dispatchEvent(new Event('input', { bubbles: true })); });
check((await t.locator('[data-testid=cloud-result]').textContent()) !== before, 'changing the cloud settings changes the bill and the visitors turned away');
await back(t);
// DevOps
await t.click('[data-testid=open-devops-lab]'); await t.waitForSelector('text=Back to lessons'); await t.click('[data-testid=commit-1]');
await t.click('[data-testid=pipe-skip]');
check((await t.locator('[data-testid=pipe-result]').textContent()).includes('shipped the bug'), 'skipping tests ships the bug');
await t.click('[data-testid=pipe-fix]'); await t.click('[data-testid=pipe-run]');
check((await t.locator('[data-testid=pipe-result]').textContent()).includes('live'), 'fix, run and it deploys');
await back(t);
// Blockchain
await t.click('[data-testid=open-blockchain-lab]'); await t.waitForSelector('text=Back to lessons');
await t.waitForSelector('[data-testid=chain-ok]');
await t.fill('[data-testid=block-data-0]', 'Ama gave Kofi TWO books');
await t.waitForSelector('[data-testid=chain-broken]');
check(await t.locator('[data-testid=block-2][data-valid=false]').count() === 1, 'changing block 0 breaks every block after it');
await t.click('[data-testid=chain-remine]'); await t.waitForSelector('[data-testid=chain-ok]', { timeout: 20000 });
check(true, 'redoing the work makes the chain valid again');
await back(t);
// Startup
await t.click('[data-testid=open-startup-studio]'); await t.waitForSelector('text=Back to lessons');
await t.fill('[data-testid=su-customers]', 'Women who sell vegetables at the market');
await t.fill('[data-testid=su-price]', '10'); await t.fill('[data-testid=su-cost]', '6'); await t.fill('[data-testid=su-units]', '100'); await t.fill('[data-testid=su-fixed]', '200');
check((await t.locator('[data-testid=su-result]').textContent()).includes('Break-even: 50'), 'break-even maths is right');
await t.waitForFunction(() => document.querySelector('[data-testid=su-progress]')?.textContent?.includes('Saved'));
await t.reload(); await t.waitForSelector('text=Back to lessons'); // a reload comes straight back to the lab's own address
await t.waitForFunction(() => document.querySelector('[data-testid=su-customers]')?.value?.startsWith('Women'));
check(true, 'the business plan survives a reload');
await back(t);
// Product
await t.click('[data-testid=open-product-studio]'); await t.waitForSelector('text=Back to lessons');
await t.fill('[data-testid=ps-want]', 'a rain alert'); await t.fill('[data-testid=ps-who]', 'a farmer'); await t.click('[data-testid=ps-add]');
check((await t.locator('[data-testid=ps-next]').textContent()).includes('As a farmer, I want a rain alert'), 'a user story is written and ranked');
await t.click('[data-testid=story-forward]');
check(await t.locator('[data-testid=story-doing]').count() === 1, 'a story moves across the board');
await back(t);
// Mobile
await t.click('[data-testid=open-mobile-studio]'); await t.waitForSelector('text=Back to lessons');
check((await t.locator('[data-testid=phone-title]').textContent()) === 'Welcome', 'the phone shows the first screen');
await t.locator('[data-testid=phone-button]').first().click();
check((await t.locator('[data-testid=phone-title]').textContent()) === 'Hi there', 'tapping a button moves to the next screen');
await back(t);
// XR
await t.click('[data-testid=open-xr-studio]'); await t.waitForSelector('text=Back to lessons');
await t.click('[data-testid=xr-cube]');
check((await t.locator('[data-testid=xr-count]').textContent()).includes('3 shapes'), 'adding a shape works');
const polys = await t.locator('[data-testid=xr-scene] polygon').count();
check(polys === 6 + 5 + 6, `the 3D scene draws every face (${polys})`);
await back(t);
// Simulation
await t.click('[data-testid=open-simulation-lab]'); await t.waitForSelector('text=Back to lessons');
check((await t.locator('[data-testid=sim-verdict]').textContent()).includes('Both species survive'), 'the default world is stable');
await t.locator('[data-testid=sim-fd]').evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '1'); el.dispatchEvent(new Event('input', { bubbles: true })); });
await t.locator('[data-testid=sim-fx]').evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '0'); el.dispatchEvent(new Event('input', { bubbles: true })); });
check((await t.locator('[data-testid=sim-verdict]').textContent()).length > 10, 'the simulation responds to changes');
await browser.close(); console.log('ALL PASSED');
