import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../lib/labs2.ts';

test('iot: no rules means stressed crops; sensible rules win with less water than a pump that never stops', () => {
  assert.ok(L.runFarm([]).health < 90);
  const good: L.Rule[] = [{ sensor: 'temp', op: '>', value: 30, then: 'fan' }, { sensor: 'moisture', op: '<', value: 45, then: 'pump' }, { sensor: 'light', op: '>', value: 85, then: 'shade' }];
  const g = L.runFarm(good); assert.ok(g.health >= 90, `health ${g.health}`); assert.ok(g.litres <= 200);
  const wasteful = L.runFarm([...good.slice(0, 1), { sensor: 'moisture', op: '<', value: 101, then: 'pump' }]);
  assert.ok(wasteful.litres > g.litres);
  assert.equal(L.runFarm(good).verdict.startsWith('Great'), true);
});
test('cloud: one small server drops visitors, a well-tuned scaler does not, and an oversized fleet costs more', () => {
  const tiny = L.runScaling({ min: 1, max: 1, scaleUpAt: 70, perServer: 100, boot: 2 }); assert.ok(tiny.droppedPct > 20);
  const good = L.runScaling({ min: 2, max: 10, scaleUpAt: 60, perServer: 100, boot: 1 }); assert.ok(good.droppedPct <= 5, `dropped ${good.droppedPct}`);
  const huge = L.runScaling({ min: 10, max: 10, scaleUpAt: 60, perServer: 100, boot: 1 }); assert.equal(huge.droppedPct, 0); assert.ok(huge.cost > good.cost);
  assert.equal(L.runScaling({ min: 3.7, max: 1, scaleUpAt: 60, perServer: 100, boot: 1 }).peakServers, 4);
});
test('devops: tests catch bugs, skipping them ships them, builds stop everything', () => {
  const [ok, testBug, buildBug] = L.COMMITS;
  assert.equal(L.runPipeline(ok).deployed, true);
  const t = L.runPipeline(testBug); assert.deepEqual([t.deployed, t.outage, t.stages[1].status], [false, false, 'failed']);
  const s = L.runPipeline(testBug, { skipTests: true }); assert.deepEqual([s.deployed, s.outage], [true, true]);
  assert.equal(L.runPipeline(buildBug).stages[2].status, 'skipped');
  assert.equal(L.runPipeline(testBug, { fixed: true }).deployed, true);
});
test('blockchain: mining meets the difficulty and tampering is detected at the right block', async () => {
  assert.equal(await L.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const b0 = await L.mine(0, 'first', L.GENESIS); const b1 = await L.mine(1, 'second', b0.hash); const b2 = await L.mine(2, 'third', b1.hash);
  assert.ok(b0.hash.startsWith('00'));
  assert.equal(await L.firstBroken([b0, b1, b2]), -1);
  assert.equal(await L.firstBroken([b0, { ...b1, data: 'hacked' }, b2]), 1);
  assert.equal(await L.firstBroken([b0, b1, { ...b2, prev: 'x' }]), 2);
  assert.equal(await L.firstBroken([]), -1);
});
test('startup: profit, break-even and safe parsing', () => {
  const p = L.profit({ price: 10, cost: 6, units: 100, fixed: 200 }); assert.deepEqual([p.margin, p.monthly, p.breakEven], [4, 200, 50]);
  assert.equal(L.profit({ price: 5, cost: 6, units: 10, fixed: 0 }).breakEven, null);
  assert.match(L.profit({ price: 10, cost: 6, units: 10, fixed: 200 }).advice, /lose money.*50/);
  const s = L.parseStartup({ name: 'x'.repeat(200), boxes: { customers: 'y'.repeat(999), evil: 'z' }, money: { price: -4, cost: 'a', units: 1e12 } });
  assert.equal(s.name.length, 60); assert.equal(s.boxes.customers.length, 400); assert.ok(!('evil' in s.boxes)); assert.deepEqual([s.money.price, s.money.cost, s.money.units], [0, 6, 1e9]);
  assert.equal(L.startupProgress(L.parseStartup({ boxes: { customers: 'women who sell veg', problem: 'long queues' } })), 22);
});
test('product: priority favours high impact for low effort, moving stays inside the board', () => {
  const b = L.parseBacklog({ stories: [{ id: 'a', text: 'big', impact: 5, effort: 5 }, { id: 'b', text: 'quick win', impact: 4, effort: 1 }, { id: 'c', text: '   ' }, { id: 'd', text: 'x', impact: 0, effort: 99 }] });
  assert.equal(b.stories.length, 3); assert.equal(b.stories[2].impact, 1); assert.equal(b.stories[2].effort, 5);
  assert.equal(L.ranked(b.stories)[0].id, 'b');
  assert.equal(L.moveStory(b, 'a', 1).stories[0].col, 'doing'); assert.equal(L.moveStory(b, 'a', -1).stories[0].col, 'todo');
  assert.equal(L.asUserStory('a farmer', 'a rain alert', 'I can protect my crops'), 'As a farmer, I want a rain alert so that I can protect my crops.');
});
test('mobile: bad links are dropped, damaged files fall back to the starter, unreachable screens are named', () => {
  assert.equal(L.parseApp('nope').screens.length, 3);
  const app = L.parseApp({ screens: [{ id: 'a', title: 'A', buttons: [{ label: 'go', to: 'b' }, { label: 'bad', to: 'zzz' }] }, { id: 'b', title: 'B' }, { id: 'c', title: 'Lonely' }] });
  assert.deepEqual(app.screens[0].buttons, [{ label: 'go', to: 'b' }]);
  assert.deepEqual(L.unreachable(app), ['Lonely']); assert.deepEqual(L.unreachable(L.STARTER_APP), []);
  assert.equal(L.parseApp({ screens: Array(30).fill({ id: 'q' }) }).screens.length, 8);
});
test('xr: perspective makes near things bigger, faces are sorted far to near, rotation is periodic', () => {
  const near = L.project([1, 0, -2], 0, 0), far = L.project([1, 0, 2], 0, 0); assert.ok(near.x > far.x);
  const a = L.project([1, 2, 3], 0, 0), b = L.project([1, 2, 3], Math.PI * 2, 0); assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9);
  const faces = L.sceneFaces([{ id: 's', kind: 'cube', pos: [0, 0, 0], size: 1, colour: '#fff' }], 0.5, 0.3);
  assert.equal(faces.length, 6); for (let i = 1; i < faces.length; i++) assert.ok(faces[i - 1].depth >= faces[i].depth);
  assert.equal(L.sceneFaces([{ id: 'p', kind: 'pyramid', pos: [0, 0, 0], size: 1, colour: '#fff' }], 0, 0).length, 5);
});
test('simulation: populations never go negative, a quiet world is stable, and extinction is reported', () => {
  const run = L.runEco({ rabbits: 40, foxes: 9 }, L.ECO_DEFAULT); assert.ok(run.every((e) => e.rabbits >= 0 && e.foxes >= 0));
  const eq = L.runEco({ rabbits: 60, foxes: 40 }, L.ECO_DEFAULT, 300); assert.ok(Math.abs(eq[300].rabbits - 60) < 5 && Math.abs(eq[300].foxes - 40) < 5);
  assert.equal(L.extinct(L.runEco({ rabbits: 40, foxes: 9 }, { rabbitBirth: 0.4, foxEat: 0.5, foxBirth: 0, foxDeath: 0 })), 'rabbits');
  assert.equal(L.extinct(L.runEco({ rabbits: 40, foxes: 9 }, { ...L.ECO_DEFAULT, foxDeath: 5 })), 'foxes');
  assert.equal(L.extinct(eq), null);
});
