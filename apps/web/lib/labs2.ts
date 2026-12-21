/** Simulation logic for the phase 4 and 5 labs. Everything is pure and deterministic so it can be tested. */

// ============================================================ IoT: a smart farm
export interface Hour { h: number; temp: number; moisture: number; light: number }
/** A made-up day on a farm: hot afternoon, soil drying out, sun from 6 to 18. */
export const FARM_DAY: Hour[] = Array.from({ length: 24 }, (_, h) => ({
  h, temp: Math.round(24 + 11 * Math.sin(((h - 9) / 24) * 2 * Math.PI)), moisture: Math.max(10, 70 - h * 2.5), light: h >= 6 && h <= 18 ? Math.round(100 * Math.sin(((h - 6) / 12) * Math.PI)) : 0,
}));
export type Sensor = 'temp' | 'moisture' | 'light';
export type Actuator = 'fan' | 'pump' | 'shade';
export interface Rule { sensor: Sensor; op: '>' | '<'; value: number; then: Actuator }
export interface FarmResult { health: number; litres: number; onHours: Record<Actuator, number>; log: { h: number; on: Actuator[] }[]; verdict: string }

/** Pump adds 8 to soil moisture per hour and uses 20 litres. Fan lowers heat stress. Shade protects from burning light. */
export function runFarm(rules: Rule[], day: Hour[] = FARM_DAY): FarmResult {
  let moisture = day[0].moisture + 20; let stress = 0; let litres = 0;
  const onHours: Record<Actuator, number> = { fan: 0, pump: 0, shade: 0 };
  const log: FarmResult['log'] = [];
  for (const d of day) {
    const read: Record<Sensor, number> = { temp: d.temp, moisture, light: d.light };
    const on = new Set<Actuator>(rules.filter((r) => (r.op === '>' ? read[r.sensor] > r.value : read[r.sensor] < r.value)).map((r) => r.then));
    moisture = Math.max(0, Math.min(100, moisture - (d.temp > 28 ? 4 : 2) + (on.has('pump') ? 12 : 0)));
    if (on.has('pump')) litres += 20;
    for (const a of on) onHours[a]++;
    if (d.temp > 32 && !on.has('fan')) stress += 3;
    if (moisture < 30) stress += 4;
    if (d.light > 90 && !on.has('shade')) stress += 1;
    if (moisture > 85) stress += 2; // waterlogged
    log.push({ h: d.h, on: [...on] });
  }
  const health = Math.max(0, 100 - stress);
  const verdict = health >= 90 && litres <= 200 ? 'Great farming! Healthy crops and water saved.' : health < 90 ? 'The crops are stressed. Check the heat, the soil and the strong sun.' : 'Healthy, but you used a lot of water. Can you save some?';
  return { health, litres, onHours, log, verdict };
}

// ============================================================ Cloud: autoscaling
/** Requests per second, one value per minute, for a made-up shop with a lunch spike and a flash sale. */
export const TRAFFIC: number[] = Array.from({ length: 60 }, (_, m) => Math.round(120 + 80 * Math.sin((m / 60) * Math.PI * 2) + (m >= 30 && m < 40 ? 420 : 0)));
export interface ScaleCfg { min: number; max: number; scaleUpAt: number; perServer: number; boot: number }
export interface ScaleResult { dropped: number; droppedPct: number; cost: number; peakServers: number; timeline: { m: number; load: number; servers: number; dropped: number }[]; verdict: string }
/** New servers take `boot` minutes to start. A server costs 1 unit per minute. */
export function runScaling(cfg: ScaleCfg, traffic: number[] = TRAFFIC): ScaleResult {
  const min = Math.max(1, Math.round(cfg.min)), max = Math.max(min, Math.round(cfg.max));
  let servers = min; const pending: { at: number; n: number }[] = []; let dropped = 0, total = 0, cost = 0, peak = servers;
  const timeline: ScaleResult['timeline'] = [];
  traffic.forEach((load, m) => {
    for (const p of pending.filter((x) => x.at === m)) servers = Math.min(max, servers + p.n);
    const capacity = servers * cfg.perServer; const drop = Math.max(0, load - capacity);
    dropped += drop; total += load; cost += servers; peak = Math.max(peak, servers);
    timeline.push({ m, load, servers, dropped: drop });
    const util = load / Math.max(1, servers * cfg.perServer);
    const inFlight = pending.filter((x) => x.at > m).reduce((n, x) => n + x.n, 0);
    if (util * 100 > cfg.scaleUpAt && servers + inFlight < max) pending.push({ at: m + cfg.boot, n: Math.min(max - servers - inFlight, Math.max(1, Math.ceil(load / (cfg.perServer * (cfg.scaleUpAt / 100))) - servers - inFlight)) });
    if (util * 100 < cfg.scaleUpAt / 3 && servers > min && !inFlight) servers--;
  });
  const droppedPct = total ? Math.round((dropped / total) * 1000) / 10 : 0;
  const verdict = droppedPct <= 1 && cost <= 260 ? 'Excellent: almost nobody was turned away and the bill is low.' : droppedPct > 1 ? `${droppedPct}% of visitors were turned away. Add servers sooner or allow more.` : 'Nobody was turned away, but you paid for too many servers.';
  return { dropped: Math.round(dropped), droppedPct, cost, peakServers: peak, timeline, verdict };
}

// ============================================================ DevOps: a pipeline
export interface Commit { id: string; message: string; bug: 'none' | 'test' | 'build'; fix: string }
export const COMMITS: Commit[] = [
  { id: 'c1', message: 'Add a discount to the checkout', bug: 'none', fix: '' },
  { id: 'c2', message: 'Round prices to two decimals', bug: 'test', fix: 'Fix the rounding so 10.005 becomes 10.01' },
  { id: 'c3', message: 'Rename a function', bug: 'build', fix: 'Update the other file that still calls the old name' },
];
export type Stage = 'build' | 'test' | 'deploy';
export interface PipelineRun { stages: { stage: Stage; status: 'passed' | 'failed' | 'skipped' }[]; deployed: boolean; outage: boolean; message: string }
/** A pipeline stops at the first failure. Skipping tests ships the bug. */
export function runPipeline(c: Commit, opts: { skipTests?: boolean; fixed?: boolean } = {}): PipelineRun {
  const bug = opts.fixed ? 'none' : c.bug;
  const stages: PipelineRun['stages'] = [];
  const build = bug === 'build' ? 'failed' : 'passed'; stages.push({ stage: 'build', status: build });
  if (build === 'failed') return { stages: [...stages, { stage: 'test', status: 'skipped' }, { stage: 'deploy', status: 'skipped' }], deployed: false, outage: false, message: 'The build failed, so nothing was deployed. Read the error and fix the code.' };
  if (opts.skipTests) { stages.push({ stage: 'test', status: 'skipped' }); stages.push({ stage: 'deploy', status: 'passed' }); return { stages, deployed: true, outage: bug === 'test', message: bug === 'test' ? 'You skipped the tests and shipped the bug. Customers are seeing wrong prices. This is why tests are not optional.' : 'It worked out, but you got lucky: you skipped the safety net.' }; }
  const test = bug === 'test' ? 'failed' : 'passed'; stages.push({ stage: 'test', status: test });
  if (test === 'failed') return { stages: [...stages, { stage: 'deploy', status: 'skipped' }], deployed: false, outage: false, message: 'The tests caught a bug before customers did. Fix it and run again.' };
  stages.push({ stage: 'deploy', status: 'passed' });
  return { stages, deployed: true, outage: false, message: 'Build, tests and deploy all passed. The change is live.' };
}

// ============================================================ Blockchain: a chain of blocks (no money, no wallets)
export interface Block { index: number; data: string; prev: string; nonce: number; hash: string }
export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const DIFFICULTY = 2; // hash must start with this many zeros
export const blockHash = (b: Pick<Block, 'index' | 'data' | 'prev' | 'nonce'>) => sha256Hex(`${b.index}|${b.prev}|${b.data}|${b.nonce}`);
export async function mine(index: number, data: string, prev: string, difficulty = DIFFICULTY): Promise<Block> {
  for (let nonce = 0; ; nonce++) { const hash = await blockHash({ index, data, prev, nonce }); if (hash.startsWith('0'.repeat(difficulty))) return { index, data, prev, nonce, hash }; }
}
export const GENESIS = '0'.repeat(64);
/** The first block that does not check out, or -1 when the whole chain is sound. */
export async function firstBroken(chain: Block[], difficulty = DIFFICULTY): Promise<number> {
  for (let i = 0; i < chain.length; i++) {
    const b = chain[i];
    if (b.prev !== (i === 0 ? GENESIS : chain[i - 1].hash)) return i;
    if ((await blockHash(b)) !== b.hash || !b.hash.startsWith('0'.repeat(difficulty))) return i;
  }
  return -1;
}

// ============================================================ Startup: money maths and a canvas
export interface Money { price: number; cost: number; units: number; fixed: number }
export function profit(m: Money) {
  const margin = m.price - m.cost; const monthly = Math.round((margin * m.units - m.fixed) * 100) / 100;
  const breakEven = margin > 0 ? Math.ceil(m.fixed / margin) : null;
  return { margin: Math.round(margin * 100) / 100, monthly, breakEven, advice: margin <= 0 ? 'Each sale loses money. Raise the price or cut the cost.' : monthly >= 0 ? `You make a profit. You need ${breakEven} sales a month to break even.` : `You lose money at ${m.units} sales a month. You need ${breakEven} to break even.` };
}
export const CANVAS_BOXES = [
  ['customers', 'Who are your customers?', 'Be specific: "women who sell vegetables at Makola", not "everyone".'],
  ['problem', 'What problem do they have?', 'What do they struggle with today?'],
  ['solution', 'What do you offer?', 'Your product or service in one sentence.'],
  ['value', 'Why would they choose you?', 'Cheaper, faster, closer, better quality?'],
  ['channels', 'How will you reach them?', 'WhatsApp, a stall, a school, word of mouth?'],
  ['money', 'How do you earn money?', 'Selling, subscriptions, commission?'],
  ['costs', 'What will it cost?', 'Stock, transport, data, wages, rent.'],
  ['partners', 'Who can help you?', 'Suppliers, mentors, a school, a community group.'],
  ['proof', 'How will you know it works?', 'One number you will watch, such as sales per week.'],
] as const;
export interface Startup { name: string; boxes: Record<string, string>; money: Money }
export const EMPTY_STARTUP: Startup = { name: '', boxes: {}, money: { price: 10, cost: 6, units: 100, fixed: 200 } };
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1e9, Math.max(0, v)) : d);
export function parseStartup(raw: unknown): Startup {
  let o: any = raw; if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { o = {}; } }
  const boxes: Record<string, string> = {}; for (const [k] of CANVAS_BOXES) boxes[k] = str(o?.boxes?.[k], 400);
  const m = o?.money ?? {};
  return { name: str(o?.name, 60), boxes, money: { price: num(m.price, 10), cost: num(m.cost, 6), units: num(m.units, 100), fixed: num(m.fixed, 200) } };
}
export const startupProgress = (s: Startup) => Math.round((CANVAS_BOXES.filter(([k]) => s.boxes[k]?.trim().length >= 5).length / CANVAS_BOXES.length) * 100);

// ============================================================ Product: a backlog and a board
export type Col = 'todo' | 'doing' | 'done';
export interface Story { id: string; text: string; impact: number; effort: number; col: Col }
export interface Backlog { stories: Story[] }
export const COLS: Col[] = ['todo', 'doing', 'done'];
const clamp15 = (v: unknown, d: number) => Math.min(5, Math.max(1, Math.round(typeof v === 'number' && Number.isFinite(v) ? v : d)));
export function parseBacklog(raw: unknown): Backlog {
  let o: any = raw; if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { o = {}; } }
  const stories = Array.isArray(o?.stories) ? o.stories.slice(0, 30).map((x: any, i: number): Story => ({ id: str(x?.id, 20) || `s${i}`, text: str(x?.text, 140), impact: clamp15(x?.impact, 3), effort: clamp15(x?.effort, 3), col: COLS.includes(x?.col) ? x.col : 'todo' })).filter((x: Story) => x.text.trim()) : [];
  return { stories };
}
/** Higher is better: lots of value for little work first. */
export const priority = (s: Pick<Story, 'impact' | 'effort'>) => Math.round((s.impact / s.effort) * 100) / 100;
export const ranked = (stories: Story[]) => [...stories].sort((a, b) => priority(b) - priority(a) || a.id.localeCompare(b.id));
export const moveStory = (b: Backlog, id: string, dir: 1 | -1): Backlog => ({ stories: b.stories.map((s) => (s.id === id ? { ...s, col: COLS[Math.min(2, Math.max(0, COLS.indexOf(s.col) + dir))] } : s)) });
export const asUserStory = (who: string, want: string, why: string) => `As ${who.trim() || 'a user'}, I want ${want.trim() || '…'} so that ${why.trim() || '…'}.`;

// ============================================================ Mobile: app screens you can tap through
export interface AppScreen { id: string; title: string; body: string; buttons: { label: string; to: string }[] }
export interface MobileApp { name: string; screens: AppScreen[] }
export const MAX_SCREENS = 8;
export const STARTER_APP: MobileApp = { name: 'My app', screens: [
  { id: 'home', title: 'Welcome', body: 'Hello! What would you like to do?', buttons: [{ label: 'Say hi', to: 'hi' }, { label: 'About', to: 'about' }] },
  { id: 'hi', title: 'Hi there', body: 'Nice to meet you!', buttons: [{ label: 'Back', to: 'home' }] },
  { id: 'about', title: 'About', body: 'I made this app myself.', buttons: [{ label: 'Back', to: 'home' }] },
] };
export function parseApp(raw: unknown): MobileApp {
  let o: any = raw; if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { o = {}; } }
  const screens: AppScreen[] = (Array.isArray(o?.screens) ? o.screens : []).slice(0, MAX_SCREENS).map((s: any, i: number) => ({ id: str(s?.id, 20).replace(/[^a-z0-9_-]/gi, '') || `s${i}`, title: str(s?.title, 30), body: str(s?.body, 200), buttons: (Array.isArray(s?.buttons) ? s.buttons : []).slice(0, 4).map((b: any) => ({ label: str(b?.label, 20), to: str(b?.to, 20) })) }));
  if (screens.length === 0) return STARTER_APP;
  const ids = new Set(screens.map((s) => s.id));
  return { name: str(o?.name, 40) || 'My app', screens: screens.map((s) => ({ ...s, buttons: s.buttons.filter((b) => b.label && ids.has(b.to)) })) };
}
/** Screens nobody can reach from the first screen. */
export function unreachable(app: MobileApp): string[] {
  const seen = new Set<string>([app.screens[0].id]); const q = [app.screens[0].id];
  while (q.length) { const cur = app.screens.find((s) => s.id === q.shift()); for (const b of cur?.buttons ?? []) if (!seen.has(b.to)) { seen.add(b.to); q.push(b.to); } }
  return app.screens.filter((s) => !seen.has(s.id)).map((s) => s.title || s.id);
}

// ============================================================ XR: a 3D scene projected to 2D
export type V3 = [number, number, number];
export interface Shape3D { id: string; kind: 'cube' | 'pyramid'; pos: V3; size: number; colour: string }
export const CUBE_VERTS: V3[] = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
export const CUBE_FACES = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
export const PYR_VERTS: V3[] = [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1], [0, -1, 0]];
export const PYR_FACES = [[0, 1, 2, 3], [4, 1, 0], [4, 2, 1], [4, 3, 2], [4, 0, 3]];
/** Rotate around the up axis (yaw) then tilt (pitch), then perspective-project. `dist` is the camera distance. */
export function project(p: V3, yaw: number, pitch: number, dist = 9, scale = 220): { x: number; y: number; z: number } {
  const [x, y, z] = p;
  const x1 = x * Math.cos(yaw) + z * Math.sin(yaw), z1 = -x * Math.sin(yaw) + z * Math.cos(yaw);
  const y2 = y * Math.cos(pitch) - z1 * Math.sin(pitch), z2 = y * Math.sin(pitch) + z1 * Math.cos(pitch);
  const k = scale / (dist + z2);
  return { x: x1 * k, y: y2 * k, z: z2 };
}
/** Faces sorted far to near (painter's algorithm), each as screen points plus a simple light level. */
export function sceneFaces(shapes: Shape3D[], yaw: number, pitch: number) {
  const out: { key: string; pts: string; colour: string; depth: number; shade: number }[] = [];
  for (const s of shapes) {
    const verts = s.kind === 'cube' ? CUBE_VERTS : PYR_VERTS, faces = s.kind === 'cube' ? CUBE_FACES : PYR_FACES;
    const world = verts.map((v) => [v[0] * s.size + s.pos[0], v[1] * s.size + s.pos[1], v[2] * s.size + s.pos[2]] as V3);
    const pr = world.map((w) => project(w, yaw, pitch));
    faces.forEach((f, i) => {
      const depth = f.reduce((n, k) => n + pr[k].z, 0) / f.length;
      out.push({ key: `${s.id}-${i}`, pts: f.map((k) => `${pr[k].x.toFixed(1)},${pr[k].y.toFixed(1)}`).join(' '), colour: s.colour, depth, shade: 0.65 + 0.35 * ((i % 3) / 2) });
    });
  }
  return out.sort((a, b) => b.depth - a.depth);
}

// ============================================================ Simulation: rabbits and foxes
export interface Eco { rabbits: number; foxes: number }
export interface EcoCfg { rabbitBirth: number; foxEat: number; foxBirth: number; foxDeath: number }
export const ECO_DEFAULT: EcoCfg = { rabbitBirth: 0.4, foxEat: 0.01, foxBirth: 0.005, foxDeath: 0.3 };
export function stepEco(e: Eco, c: EcoCfg, dt = 0.1): Eco {
  const r = e.rabbits + dt * (c.rabbitBirth * e.rabbits - c.foxEat * e.rabbits * e.foxes);
  const f = e.foxes + dt * (c.foxBirth * e.rabbits * e.foxes - c.foxDeath * e.foxes);
  return { rabbits: Math.max(0, r), foxes: Math.max(0, f) };
}
export function runEco(start: Eco, c: EcoCfg, steps = 600): Eco[] { const out = [start]; for (let i = 0; i < steps; i++) out.push(stepEco(out[i], c)); return out; }
export const extinct = (run: Eco[]) => (run[run.length - 1].foxes < 1 ? 'foxes' : run[run.length - 1].rabbits < 1 ? 'rabbits' : null);
