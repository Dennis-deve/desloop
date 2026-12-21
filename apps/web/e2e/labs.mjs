// Game Studio, Robotics Lab and Data Lab in a real browser. Usage: node e2e/labs.mjs <child-username> <password>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [user, pass] = process.argv.slice(2);
const web = 'http://localhost:3000';
const check = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  ', m); };
const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
await page.goto(web + '/signin');
await page.fill('input[autocomplete=username]', user);
await page.fill('input[type=password]', pass);
await page.click('button:has-text("Sign in")');
await page.waitForSelector('[data-testid=open-game]:not([disabled])');

// Game studio
await page.click('[data-testid=open-game]'); await page.waitForSelector('text=Back to lessons');
const tpl = page.locator('[data-testid^=new-site-]').first();
await tpl.click();
const frame = page.frameLocator('[data-testid=site-preview]');
await frame.locator('canvas').first().waitFor();
check(true, 'game template draws a canvas');
await page.click('text=Save and go back');
await page.waitForSelector('[data-testid=site-list]');
check((await page.locator('[data-testid=site-list]').textContent()).length > 0, 'saved game appears in My games');
await page.click('text=← Back to lessons');

// Robotics
await page.click('[data-testid=open-robotics]'); await page.waitForSelector('text=Back to lessons');
await page.click('[data-testid=robot-level-1]');
await page.click('[data-testid=robot-run]', { trial: true }).catch(() => {});
check(await page.locator('[data-testid=robot-run]').isDisabled(), 'Run is disabled with an empty program');
for (let i = 0; i < 3; i++) await page.click('[data-testid=cmd-forward]');
await page.click('[data-testid=robot-run]');
await page.waitForFunction(() => document.querySelector('[data-testid=robot-msg]')?.textContent?.includes('reached the flag'), null, { timeout: 8000 });
check(true, 'robot reaches the flag on level 1');
await page.click('[data-testid=robot-next]');
await page.click('[data-testid=cmd-left]'); await page.click('[data-testid=cmd-forward]'); await page.click('[data-testid=robot-run]');
await page.waitForFunction(() => document.querySelector('[data-testid=robot-msg]')?.textContent?.includes('wall'), null, { timeout: 8000 });
check(true, 'bumping into the edge says so kindly');
await page.click('text=← All levels');
check((await page.locator('[data-testid=robot-level-1]').textContent()).includes('again'), 'level 1 is remembered as done');
// level 5 with a repeat
await page.click('[data-testid=robot-level-5]');
await page.click('[data-testid=repeat-7]'); await page.click('[data-testid=cmd-forward]'); await page.click('[data-testid=end-repeat]');
await page.click('[data-testid=cmd-forward]');
await page.click('[data-testid=robot-run]');
await page.waitForFunction(() => document.querySelector('[data-testid=robot-msg]')?.textContent?.includes('reached the flag'), null, { timeout: 12000 });
check(true, 'Repeat blocks solve level 5');
await page.click('text=← All levels'); await page.click('text=← Back to lessons');

// Data lab
await page.click('[data-testid=open-data]'); await page.waitForSelector('text=Back to lessons');
await page.locator('[data-testid=chart]').waitFor();
check((await page.locator('[data-testid=stats]').textContent()).includes('Average'), 'sample data shows a chart and stats');
await page.fill('[data-testid=csv]', 'fruit,count\nmango,10\npawpaw,4\nbanana,7');
await page.waitForFunction(() => document.querySelector('[data-testid=stats]')?.textContent?.includes('Total: 21'));
check(true, 'pasted data updates the stats');
await page.fill('[data-testid=csv]', 'only,words\na,b');
await page.locator('text=I need at least one column of numbers').waitFor();
check(true, 'bad data gets a friendly message');

await page.click('text=← Back to lessons');
check((await page.locator('[data-testid=challenges]').textContent()).includes('Finish 2 lessons'), 'weekly challenges show on the home screen');
// ML lab
await page.click('[data-testid=open-ml]'); await page.waitForSelector('text=Back to lessons');
check((await page.locator('[data-testid=ml-accuracy]').textContent()).includes('%'), 'ML lab shows accuracy on unseen examples');
await page.locator('[data-testid=ml-chart]').scrollIntoViewIfNeeded();
const box = await page.locator('[data-testid=ml-chart]').boundingBox();
await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.3);
await page.locator('[data-testid=ml-answer]').waitFor();
check((await page.locator('[data-testid=ml-answer]').textContent()).includes('mango'), 'tapping near the mangoes is answered "mango"');
await page.click('[data-testid=ml-add-pawpaw]');
await page.locator('[data-testid=ml-chart]').scrollIntoViewIfNeeded();
const box2 = await page.locator('[data-testid=ml-chart]').boundingBox();
await page.mouse.click(box2.x + box2.width * 0.2, box2.y + box2.height * 0.3);
await page.waitForFunction(() => document.querySelector('[data-testid=ml-accuracy]')?.textContent.includes('11 examples'));
check(true, 'adding an example teaches the model');

// Network lab
await page.click('text=← Back to lessons');
await page.click('[data-testid=open-network]'); await page.waitForSelector('text=Back to lessons');
await page.click('[data-testid=net-level-2]');
const tapPair = async (a, b) => { await page.click(`[data-testid=net-dev-${a}]`); await page.click(`[data-testid=net-dev-${b}]`); };
await tapPair('phone', 'r1'); await tapPair('r1', 'server');
await page.click('[data-testid=net-send]');
await page.waitForFunction(() => document.querySelector('[data-testid=net-msg]')?.textContent?.includes('single point'), null, { timeout: 8000 });
check(true, 'a network with one road is told about the single point of failure');
await tapPair('phone', 'r2'); await tapPair('r2', 'server');
check(await page.locator('[data-testid=net-cable]').count() === 4, 'four cables drawn');
await page.click('[data-testid=net-send]');
await page.waitForFunction(() => document.querySelector('[data-testid=net-msg]')?.textContent?.includes('Brilliant'), null, { timeout: 8000 });
check(true, 'two roads win the backup challenge');

// Design studio
await page.click('text=← All challenges'); await page.click('text=← Back to lessons');
await page.click('[data-testid=open-design]'); await page.waitForSelector('text=Back to lessons');
await page.click('[data-testid=new-design-poster]');
await page.waitForSelector('[data-testid=design-canvas] text');
check(await page.locator('[data-testid=design-canvas] text').count() >= 3, 'poster template draws its words');
await page.click('[data-testid=add-text]');
await page.fill('[data-testid=design-text]', 'Hello <b>Ghana</b>');
check((await page.locator('[data-testid=design-canvas]').textContent()).includes('Hello <b>Ghana</b>'), 'words appear as plain text, never as markup');
check(await page.locator('[data-testid=design-canvas] b').count() === 0, 'no HTML injected into the page');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=design-svg]')]);
check(dl.suggestedFilename().endsWith('.svg'), 'SVG downloads');
await page.click('text=Save and go back');
check((await page.locator('[data-testid=design-list]').textContent()).includes('School poster'), 'design saved in My designs');
await page.click('text=← Back to lessons'); await page.click('[data-testid=open-lab]'); await page.waitForSelector('text=Back to lessons');
check(!(await page.locator('body').textContent()).includes('School poster'), 'the coding lab does not list designs');

// Careers is only for 13 to 17: this 7-12 child must not see it
await page.click('text=← Back to lessons').catch(() => {});
check(await page.locator('[data-testid=open-careers]').count() === 0, 'a 7 to 12 year old does not see Careers');

await page.click('text=← Back to lessons').catch(() => {});
await page.click('[data-testid=open-creator]'); await page.waitForSelector('text=Back to lessons');
check(await page.locator('[data-testid=new-piece-story]').count() === 1 && await page.locator('[data-testid=new-piece-announce]').count() === 0, 'children get stories but not business announcements');
await browser.close();
console.log('ALL PASSED');
