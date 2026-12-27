'use client';
import { Agents, Clubs, Investors, Talent } from './circles';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SyncClient } from '@desloop/sync-client';
import type { Band } from '../lib/age';
import * as L from '../lib/labs2';
import { CyberRange } from './cyber-range';
import { Marketplace, Social, Ventures } from './community';
import { useSavedDoc } from './use-saved-doc';
import { CircuitLab } from './circuit-lab';

export interface Ctx { client: SyncClient | null; band: Band; onExit: () => void }
export interface ExtraLab { key: string; name: string; emoji: string; min: Band; render: (c: Ctx) => ReactNode }

const Head = ({ title, why, onExit }: { title: string; why: string; onExit: () => void }) => (
  <>
    <button className="ghost small" onClick={onExit}>← Back to lessons</button>
    <h2>{title}</h2>
    <section className="card reallife"><h3>🌍 Why this matters</h3><p style={{ margin: 0 }}>{why}</p></section>
  </>
);
const Slider = ({ label, value, min, max, step = 1, on, id }: { label: string; value: number; min: number; max: number; step?: number; on: (n: number) => void; id: string }) => (
  <label>{label}: <b>{value}</b><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(Number(e.target.value))} data-testid={id} /></label>
);

// ---------------------------------------------------------------- IoT
function IotLab({ onExit }: Ctx) {
  const [rules, setRules] = useState<L.Rule[]>([{ sensor: 'temp', op: '>', value: 30, then: 'fan' }]);
  const [res, setRes] = useState<L.FarmResult | null>(null);
  const upd = (i: number, p: Partial<L.Rule>) => { setRules(rules.map((r, j) => (j === i ? { ...r, ...p } : r))); setRes(null); };
  const W = 360, H = 120;
  const line = (f: (h: L.Hour) => number, max: number) => L.FARM_DAY.map((d) => `${(d.h / 23) * W},${H - (f(d) / max) * H}`).join(' ');
  return (
    <>
      <Head title="🌾 IoT lab: the smart farm" onExit={onExit} why="Farms, factories and cities use small sensors and machines that react by themselves: a pump that starts when the soil is dry, a fan when it is hot. Engineers write the rules, then test them. Here the farm and its readings are made up." />
      <section className="card">
        <p><b>One day on the farm.</b> <span style={{ color: '#f97316' }}>Heat</span>, <span style={{ color: '#06b6d4' }}>soil water</span> and <span style={{ color: '#eab308' }}>sunlight</span> across 24 hours.</p>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 480 }} role="img" aria-label="Farm sensor readings over a day"><polyline fill="none" stroke="#f97316" strokeWidth="2" points={line((d) => d.temp, 40)} /><polyline fill="none" stroke="#06b6d4" strokeWidth="2" points={line((d) => d.moisture, 100)} /><polyline fill="none" stroke="#eab308" strokeWidth="2" points={line((d) => d.light, 100)} /></svg>
      </section>
      <section className="card">
        <h3 style={{ marginTop: 0 }}>Your rules</h3>
        {rules.map((r, i) => (
          <div key={i} className="row" style={{ marginBottom: 8 }} data-testid={`iot-rule-${i}`}>
            <span>IF</span>
            <select aria-label="Sensor" value={r.sensor} onChange={(e) => upd(i, { sensor: e.target.value as L.Sensor })}><option value="temp">heat (°C)</option><option value="moisture">soil water (%)</option><option value="light">sunlight (%)</option></select>
            <select aria-label="Operator" value={r.op} onChange={(e) => upd(i, { op: e.target.value as '>' | '<' })}><option value=">">is more than</option><option value="<">is less than</option></select>
            <input aria-label="Value" type="number" style={{ width: 80 }} value={r.value} onChange={(e) => upd(i, { value: Number(e.target.value) })} />
            <span>THEN turn on the</span>
            <select aria-label="Machine" value={r.then} onChange={(e) => upd(i, { then: e.target.value as L.Actuator })}><option value="fan">fan 🌀</option><option value="pump">water pump 💧</option><option value="shade">shade 🌂</option></select>
            <button className="ghost small" onClick={() => { setRules(rules.filter((_, j) => j !== i)); setRes(null); }}>Remove</button>
          </div>
        ))}
        <div className="row">
          {rules.length < 6 && <button className="ghost" onClick={() => { setRules([...rules, { sensor: 'moisture', op: '<', value: 40, then: 'pump' }]); setRes(null); }} data-testid="iot-add">➕ Add a rule</button>}
          <button onClick={() => setRes(L.runFarm(rules))} data-testid="iot-run">▶ Run the day</button>
        </div>
      </section>
      {res && <section className="card" data-testid="iot-result"><h3 style={{ marginTop: 0 }}>Crop health: {res.health}%  ·  Water used: {res.litres} litres</h3><p className={`msg ${res.health >= 90 && res.litres <= 200 ? 'ok' : 'error'}`}>{res.verdict}</p><p><small>Machine hours: fan {res.onHours.fan}, pump {res.onHours.pump}, shade {res.onHours.shade}. Goal: 90% health using 200 litres or less.</small></p></section>}
    </>
  );
}

// ---------------------------------------------------------------- Cloud
function CloudLab({ onExit }: Ctx) {
  const [cfg, setCfg] = useState<L.ScaleCfg>({ min: 1, max: 4, scaleUpAt: 80, perServer: 100, boot: 3 });
  const r = useMemo(() => L.runScaling(cfg), [cfg]);
  const W = 360, H = 130, maxY = Math.max(...L.TRAFFIC, ...r.timeline.map((t) => t.servers * cfg.perServer)) * 1.05;
  const pts = (f: (t: (typeof r.timeline)[number]) => number) => r.timeline.map((t) => `${(t.m / 59) * W},${H - (f(t) / maxY) * H}`).join(' ');
  const set = (p: Partial<L.ScaleCfg>) => setCfg({ ...cfg, ...p });
  return (
    <>
      <Head title="☁️ Cloud lab: autoscaling" onExit={onExit} why="When a shop has a flash sale, thousands arrive at once. Cloud systems add servers when it gets busy and remove them when it is quiet, so nobody is turned away and you do not pay for empty machines. This is the idea behind keeping desloop itself online." />
      <section className="card">
        <p>Traffic for one hour at a made-up online shop. The big jump is a flash sale. <span style={{ color: '#ef4444' }}>Red</span> is visitors, <span style={{ color: '#22c55e' }}>green</span> is what your servers can handle.</p>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 480 }} role="img" aria-label="Visitors and server capacity over an hour"><polyline fill="none" stroke="#ef4444" strokeWidth="2" points={pts((t) => t.load)} /><polyline fill="none" stroke="#22c55e" strokeWidth="2" points={pts((t) => t.servers * cfg.perServer)} /></svg>
        <Slider id="cloud-min" label="Always-on servers" value={cfg.min} min={1} max={10} on={(n) => set({ min: n, max: Math.max(cfg.max, n) })} />
        <Slider id="cloud-max" label="Most servers allowed" value={cfg.max} min={1} max={12} on={(n) => set({ max: n, min: Math.min(cfg.min, n) })} />
        <Slider id="cloud-at" label="Add servers when busier than (%)" value={cfg.scaleUpAt} min={30} max={95} step={5} on={(n) => set({ scaleUpAt: n })} />
        <Slider id="cloud-boot" label="Minutes a new server takes to start" value={cfg.boot} min={1} max={6} on={(n) => set({ boot: n })} />
      </section>
      <section className="card" data-testid="cloud-result"><h3 style={{ marginTop: 0 }}>Turned away: {r.droppedPct}%  ·  Bill: {r.cost} units  ·  Most servers: {r.peakServers}</h3><p className={`msg ${r.droppedPct <= 1 && r.cost <= 260 ? 'ok' : 'error'}`}>{r.verdict}</p><small>Each server handles {cfg.perServer} visitors a second and costs 1 unit a minute.</small></section>
    </>
  );
}

// ---------------------------------------------------------------- DevOps
function DevopsLab({ onExit }: Ctx) {
  const [i, setI] = useState(0); const [fixed, setFixed] = useState(false); const [run, setRun] = useState<L.PipelineRun | null>(null);
  const c = L.COMMITS[i];
  const colour = { passed: '#22c55e', failed: '#ef4444', skipped: '#94a3b8' } as const;
  const go = (o: { skipTests?: boolean } = {}) => setRun(L.runPipeline(c, { ...o, fixed }));
  return (
    <>
      <Head title="🔧 DevOps lab: the pipeline" onExit={onExit} why="Professional teams do not copy files to a server by hand. Every change goes through an automatic pipeline that builds the app, runs tests and only then publishes it, so mistakes are caught before customers see them." />
      <section className="card">
        <div className="row">{L.COMMITS.map((x, k) => <button key={x.id} className={k === i ? '' : 'ghost'} onClick={() => { setI(k); setFixed(false); setRun(null); }} data-testid={`commit-${k}`}>Change {k + 1}</button>)}</div>
        <p><b>Commit:</b> “{c.message}”</p>
        <div className="row"><button onClick={() => go()} data-testid="pipe-run">▶ Run the pipeline</button>
          {c.bug === 'test' && <button className="danger" onClick={() => go({ skipTests: true })} data-testid="pipe-skip">⚠ Skip the tests</button>}
          {c.bug !== 'none' && !fixed && <button className="ghost" onClick={() => { setFixed(true); setRun(null); }} data-testid="pipe-fix">🩹 Fix: {c.fix}</button>}</div>
        {fixed && <p className="msg ok">Fix applied. Run the pipeline again.</p>}
      </section>
      {run && <section className="card" data-testid="pipe-result"><div className="row">{run.stages.map((s) => <span key={s.stage} className="chip" style={{ background: colour[s.status], color: '#fff' }}>{s.stage}: {s.status}</span>)}</div><p className={`msg ${run.outage ? 'error' : run.deployed ? 'ok' : 'info'}`}>{run.message}</p></section>}
    </>
  );
}

// ---------------------------------------------------------------- Blockchain
function ChainLab({ onExit }: Ctx) {
  const [blocks, setBlocks] = useState<L.Block[]>([]); const [broken, setBroken] = useState(-1); const [busy, setBusy] = useState(false);
  useEffect(() => { (async () => { let prev = L.GENESIS; const out: L.Block[] = []; for (const [i, d] of ['Ama gave Kofi a book', 'Kofi lent Esi a pen', 'Esi returned the pen'].entries()) { const b = await L.mine(i, d, prev); out.push(b); prev = b.hash; } setBlocks(out); })(); }, []);
  useEffect(() => { void L.firstBroken(blocks).then(setBroken); }, [blocks]);
  async function remine(from: number) { setBusy(true); const out = blocks.slice(0, from); let prev = from === 0 ? L.GENESIS : out[from - 1].hash; for (let i = from; i < blocks.length; i++) { const b = await L.mine(i, blocks[i].data, prev); out.push(b); prev = b.hash; } setBlocks(out); setBusy(false); }
  return (
    <>
      <Head title="⛓️ Blockchain lab: a chain you cannot quietly change" onExit={onExit} why="A blockchain is a list of records where each one carries a fingerprint (a hash) of the one before it. Change an old record and every fingerprint after it stops matching, so tampering is obvious. Land records, certificates and supply chains use this idea. This lab is only about how the chain works: there is no money, no coins and no wallets." />
      <section className="card">
        <p>Each block's fingerprint starts with <code>00</code> (that is the “work” of mining). <b>Try changing the words in an early block.</b></p>
        <div style={{ display: 'grid', gap: 10 }} data-testid="chain">
          {blocks.map((b, i) => { const bad = broken !== -1 && i >= broken; return (
            <div key={i} className="card" style={{ marginTop: 0, borderColor: bad ? '#ef4444' : '#22c55e', borderWidth: 2 }} data-testid={`block-${i}`} data-valid={!bad}>
              <b>Block {i} {bad ? '❌ broken' : '✅ valid'}</b>
              <input aria-label={`Block ${i} words`} data-testid={`block-data-${i}`} value={b.data} maxLength={60} onChange={(e) => setBlocks(blocks.map((x, j) => (j === i ? { ...x, data: e.target.value } : x)))} />
              <small style={{ wordBreak: 'break-all', display: 'block' }}>Fingerprint: {b.hash.slice(0, 20)}… · Points to: {b.prev.slice(0, 12)}…</small>
            </div>); })}
        </div>
        {broken !== -1 && <><p className="msg error" data-testid="chain-broken">Block {broken} no longer matches its fingerprint, so every block after it is broken too. To “fix” it you would have to redo the work for every later block.</p><button onClick={() => remine(broken)} disabled={busy} data-testid="chain-remine">{busy ? 'Working…' : '⛏ Redo the work from here'}</button></>}
        {broken === -1 && blocks.length > 0 && <p className="msg ok" data-testid="chain-ok">The whole chain is valid.</p>}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Startup
function StartupStudio({ client, onExit }: Ctx) {
  const { doc, change, ready, state } = useSavedDoc(client!, 'startup', 'startup.json', L.parseStartup, L.EMPTY_STARTUP, 'My business plan');
  const p = L.profit(doc.money); const progress = L.startupProgress(doc);
  const m = (k: keyof L.Money, v: number) => change({ ...doc, money: { ...doc.money, [k]: Math.max(0, v) } });
  if (!ready) return <p>Loading…</p>;
  return (
    <>
      <Head title="🚀 Startup studio" onExit={onExit} why="Every business starts with a plain-language plan and some simple arithmetic: who needs this, what do they pay, and do I earn more than I spend? Many shops fail because the owner never worked out the break-even number." />
      <section className="card">
        <label>Business name<input data-testid="su-name" value={doc.name} maxLength={60} onChange={(e) => change({ ...doc, name: e.target.value })} /></label>
        <div className="bar" aria-label={`${progress}% of the plan filled in`}><span style={{ width: `${progress}%` }} /></div><small data-testid="su-progress">Plan {progress}% complete · {state}</small>
      </section>
      <section className="grid two">{L.CANVAS_BOXES.map(([k, q, hint]) => (
        <label key={k} className="card" style={{ marginTop: 0 }}><b>{q}</b><small style={{ fontWeight: 600 }}>{hint}</small><textarea rows={3} maxLength={400} data-testid={`su-${k}`} value={doc.boxes[k] ?? ''} onChange={(e) => change({ ...doc, boxes: { ...doc.boxes, [k]: e.target.value } })} /></label>
      ))}</section>
      <section className="card" data-testid="su-money">
        <h3 style={{ marginTop: 0 }}>Will it make money?</h3>
        <div className="grid two">{([['price', 'Price you charge (each)'], ['cost', 'What it costs you (each)'], ['units', 'Sales per month'], ['fixed', 'Fixed costs per month (rent, data, wages)']] as const).map(([k, label]) => <label key={k}>{label}<input type="number" min={0} data-testid={`su-${k}`} value={doc.money[k]} onChange={(e) => m(k, Number(e.target.value))} /></label>)}</div>
        <p data-testid="su-result"><b>Profit each month: {p.monthly}</b>{p.breakEven !== null && <> · Break-even: {p.breakEven} sales</>}</p><p className={`msg ${p.monthly >= 0 && p.margin > 0 ? 'ok' : 'error'}`}>{p.advice}</p>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Product
function ProductStudio({ client, onExit }: Ctx) {
  const { doc, change, ready, state } = useSavedDoc(client!, 'product', 'backlog.json', L.parseBacklog, { stories: [] } as L.Backlog, 'My product backlog');
  const [who, setWho] = useState(''); const [want, setWant] = useState(''); const [why, setWhy] = useState(''); const [impact, setImpact] = useState(3); const [effort, setEffort] = useState(3);
  if (!ready) return <p>Loading…</p>;
  const add = () => { if (!want.trim()) return; change({ stories: [...doc.stories, { id: `s${Date.now().toString(36)}`, text: L.asUserStory(who, want, why), impact, effort, col: 'todo' as const }].slice(0, 30) }); setWant(''); setWhy(''); };
  const next = L.ranked(doc.stories.filter((s) => s.col === 'todo')).slice(0, 3);
  return (
    <>
      <Head title="🧭 Product studio" onExit={onExit} why="Good products are not built by guessing. Teams write what users need as short stories, score each one for value and effort, and build the best value for the least work first." />
      <section className="card">
        <h3 style={{ marginTop: 0 }}>Add a user story</h3>
        <label>Who is it for?<input data-testid="ps-who" value={who} placeholder="a farmer" onChange={(e) => setWho(e.target.value)} maxLength={40} /></label>
        <label>What do they want?<input data-testid="ps-want" value={want} placeholder="a rain alert" onChange={(e) => setWant(e.target.value)} maxLength={50} /></label>
        <label>Why?<input data-testid="ps-why" value={why} placeholder="I can protect my crops" onChange={(e) => setWhy(e.target.value)} maxLength={50} /></label>
        <div className="row"><label>Value to users (1 to 5)<select value={impact} onChange={(e) => setImpact(Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label><label>Work needed (1 to 5)<select value={effort} onChange={(e) => setEffort(Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label></div>
        <button onClick={add} data-testid="ps-add" disabled={!want.trim()}>Add to backlog</button> <small>{state}</small>
      </section>
      {next.length > 0 && <section className="card" data-testid="ps-next"><h3 style={{ marginTop: 0 }}>Do next (best value for the least work)</h3><ol style={{ margin: 0, paddingLeft: 20 }}>{next.map((s) => <li key={s.id}>{s.text} <small>(score {L.priority(s)})</small></li>)}</ol></section>}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }} data-testid="ps-board">{L.COLS.map((col) => (
        <section key={col} className="card" style={{ marginTop: 0 }}><h3 style={{ marginTop: 0, textTransform: 'capitalize' }}>{col === 'todo' ? 'To do' : col}</h3>
          {doc.stories.filter((s) => s.col === col).map((s) => (
            <div key={s.id} className="panel-soft" style={{ marginBottom: 8 }} data-testid={`story-${col}`}><p style={{ margin: 0 }}>{s.text}</p><small>Value {s.impact} · Work {s.effort}</small>
              <div className="row" style={{ marginTop: 6 }}>{col !== 'todo' && <button className="ghost small" onClick={() => change(L.moveStory(doc, s.id, -1))}>←</button>}{col !== 'done' && <button className="ghost small" data-testid="story-forward" onClick={() => change(L.moveStory(doc, s.id, 1))}>→</button>}<button className="danger small" onClick={() => change({ stories: doc.stories.filter((x) => x.id !== s.id) })}>✕</button></div></div>
          ))}</section>
      ))}</div>
    </>
  );
}

// ---------------------------------------------------------------- Mobile
function MobileStudio({ client, onExit }: Ctx) {
  const { doc, change, ready, state } = useSavedDoc(client!, 'mobile', 'app.json', L.parseApp, L.STARTER_APP, 'My app');
  const [sel, setSel] = useState(0); const [at, setAt] = useState(doc.screens[0]?.id ?? 'home');
  if (!ready) return <p>Loading…</p>;
  const s = doc.screens[Math.min(sel, doc.screens.length - 1)];
  const cur = doc.screens.find((x) => x.id === at) ?? doc.screens[0];
  const upd = (p: Partial<L.AppScreen>) => change({ ...doc, screens: doc.screens.map((x) => (x.id === s.id ? { ...x, ...p } : x)) });
  const lost = L.unreachable(doc);
  return (
    <>
      <Head title="📱 Mobile studio: design an app" onExit={onExit} why="Most people in Africa meet the internet on a phone. Before writing code, app designers sketch the screens and how people move between them, then tap through it like a real app to find confusing parts." />
      <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'start' }}>
        <section className="card" style={{ marginTop: 0 }}>
          <label>App name<input value={doc.name} maxLength={40} onChange={(e) => change({ ...doc, name: e.target.value })} /></label>
          <div className="row">{doc.screens.map((x, k) => <button key={x.id} className={k === sel ? '' : 'ghost small'} onClick={() => setSel(k)} data-testid={`screen-tab-${k}`}>{x.title || x.id}</button>)}
            {doc.screens.length < L.MAX_SCREENS && <button className="ghost small" data-testid="screen-add" onClick={() => { const id = `s${Date.now().toString(36).slice(-4)}`; change({ ...doc, screens: [...doc.screens, { id, title: 'New screen', body: '', buttons: [] }] }); setSel(doc.screens.length); }}>➕ Screen</button>}</div>
          <label>Screen title<input data-testid="screen-title" value={s.title} maxLength={30} onChange={(e) => upd({ title: e.target.value })} /></label>
          <label>Words on the screen<textarea rows={3} maxLength={200} value={s.body} onChange={(e) => upd({ body: e.target.value })} /></label>
          {s.buttons.map((b, k) => <div key={k} className="row"><input aria-label="Button label" value={b.label} maxLength={20} onChange={(e) => upd({ buttons: s.buttons.map((y, j) => (j === k ? { ...y, label: e.target.value } : y)) })} /><select aria-label="Goes to" value={b.to} onChange={(e) => upd({ buttons: s.buttons.map((y, j) => (j === k ? { ...y, to: e.target.value } : y)) })}>{doc.screens.map((x) => <option key={x.id} value={x.id}>{x.title || x.id}</option>)}</select><button className="ghost small" onClick={() => upd({ buttons: s.buttons.filter((_, j) => j !== k) })}>✕</button></div>)}
          {s.buttons.length < 4 && <button className="ghost" data-testid="button-add" onClick={() => upd({ buttons: [...s.buttons, { label: 'Next', to: doc.screens[0].id }] })}>➕ Button</button>}
          {doc.screens.length > 1 && <button className="danger small" style={{ marginLeft: 8 }} onClick={() => { const id = s.id; change({ ...doc, screens: doc.screens.filter((x) => x.id !== id).map((x) => ({ ...x, buttons: x.buttons.filter((b) => b.to !== id) })) }); setSel(0); setAt(doc.screens.find((x) => x.id !== id)!.id); }}>Delete screen</button>}
          {lost.length > 0 && <p className="msg info" data-testid="screen-lost">No button leads to: {lost.join(', ')}.</p>}<small>{state}</small>
        </section>
        <section style={{ justifySelf: 'center' }}>
          <div data-testid="phone" style={{ width: 260, minHeight: 420, border: '10px solid #111', borderRadius: 34, background: 'var(--surface)', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <b style={{ fontSize: '1.2rem' }} data-testid="phone-title">{cur.title}</b><p style={{ flex: 1 }}>{cur.body}</p>
            {cur.buttons.map((b, k) => <button key={k} onClick={() => setAt(b.to)} data-testid="phone-button">{b.label}</button>)}
          </div>
          <p style={{ textAlign: 'center' }}><small>Tap the buttons to try it</small></p>
        </section>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- XR
function XrLab({ onExit }: Ctx) {
  const [shapes, setShapes] = useState<L.Shape3D[]>([{ id: 'a', kind: 'cube', pos: [-1.5, 0, 0], size: 1, colour: '#3b82f6' }, { id: 'b', kind: 'pyramid', pos: [1.8, 0, 0.5], size: 1, colour: '#f97316' }]);
  const [yaw, setYaw] = useState(0.6); const [pitch, setPitch] = useState(0.35); const [spin, setSpin] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { if (!spin) return; const t = setInterval(() => setYaw((y) => y + 0.03), 40); return () => clearInterval(t); }, [spin]);
  const faces = L.sceneFaces(shapes, yaw, pitch);
  const COLOURS = ['#3b82f6', '#f97316', '#22c55e', '#ec4899', '#eab308', '#a855f7'];
  const add = (kind: 'cube' | 'pyramid') => shapes.length < 12 && setShapes([...shapes, { id: `n${Date.now().toString(36)}`, kind, pos: [Math.round((Math.random() * 6 - 3) * 2) / 2, 0, Math.round((Math.random() * 4 - 2) * 2) / 2], size: 1, colour: COLOURS[shapes.length % COLOURS.length] }]);
  return (
    <>
      <Head title="🥽 XR studio: build in 3D" onExit={onExit} why="Virtual and augmented reality place objects in 3D space and redraw them as you move your head or phone. Underneath, it is all geometry: turning 3D points into the 2D picture your screen can show. Try it by dragging to look around." />
      <section className="card">
        <svg viewBox="-200 -150 400 300" data-testid="xr-scene" role="img" aria-label="3D scene. Drag to look around." style={{ width: '100%', maxWidth: 520, background: 'var(--surface-2)', borderRadius: 12, touchAction: 'none', cursor: 'grab' }}
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; (e.target as Element).setPointerCapture?.(e.pointerId); }}
          onPointerMove={(e) => { if (!drag.current) return; setYaw((y) => y + (e.clientX - drag.current!.x) * 0.01); setPitch((p) => Math.max(-1.2, Math.min(1.2, p + (e.clientY - drag.current!.y) * 0.01))); drag.current = { x: e.clientX, y: e.clientY }; }}
          onPointerUp={() => { drag.current = null; }}>
          <rect x="-200" y="-150" width="400" height="300" fill="transparent" />
          {faces.map((f) => <polygon key={f.key} points={f.pts} fill={f.colour} fillOpacity={f.shade} stroke="#0b1020" strokeWidth="1.2" strokeLinejoin="round" />)}
        </svg>
        <div className="row" style={{ marginTop: 10 }}>
          <button onClick={() => add('cube')} data-testid="xr-cube">➕ Cube</button><button onClick={() => add('pyramid')} data-testid="xr-pyramid">➕ Pyramid</button>
          <button className="ghost" onClick={() => setSpin(!spin)} data-testid="xr-spin">{spin ? '⏸ Stop spinning' : '🔄 Spin'}</button><button className="ghost" onClick={() => { setYaw(0.6); setPitch(0.35); }}>Reset view</button>
          <button className="danger small" onClick={() => setShapes(shapes.slice(0, -1))} disabled={shapes.length === 0}>Remove last</button>
        </div>
        <p data-testid="xr-count"><small>{shapes.length} shapes · {faces.length} faces drawn from far to near. This scene is not saved.</small></p>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Simulation
function SimLab({ onExit }: Ctx) {
  const [c, setC] = useState<L.EcoCfg>(L.ECO_DEFAULT); const [start, setStart] = useState<L.Eco>({ rabbits: 40, foxes: 9 });
  const run = useMemo(() => L.runEco(start, c), [c, start]);
  const W = 360, H = 140, maxY = Math.max(...run.map((e) => Math.max(e.rabbits, e.foxes)), 10) * 1.05;
  const pl = (k: 'rabbits' | 'foxes') => run.map((e, i) => `${(i / (run.length - 1)) * W},${H - (e[k] / maxY) * H}`).join(' ');
  const gone = L.extinct(run);
  return (
    <>
      <Head title="🦊 Simulation lab: rabbits and foxes" onExit={onExit} why="Scientists, city planners and farmers build simulations to ask “what if?” before they change something real: how many fish can a lake lose, how many buses a city needs. Change the numbers and watch the world respond." />
      <section className="card">
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 520 }} role="img" aria-label="Rabbit and fox numbers over time" data-testid="sim-chart"><polyline fill="none" stroke="#22c55e" strokeWidth="2" points={pl('rabbits')} /><polyline fill="none" stroke="#f97316" strokeWidth="2" points={pl('foxes')} /></svg>
        <p><span style={{ color: '#22c55e' }}>■</span> rabbits &nbsp; <span style={{ color: '#f97316' }}>■</span> foxes</p>
        <Slider id="sim-rb" label="How fast rabbits breed" value={c.rabbitBirth} min={0.1} max={1} step={0.05} on={(n) => setC({ ...c, rabbitBirth: n })} />
        <Slider id="sim-fd" label="How fast foxes die without food" value={c.foxDeath} min={0} max={1} step={0.05} on={(n) => setC({ ...c, foxDeath: n })} />
        <Slider id="sim-fx" label="Starting foxes" value={start.foxes} min={0} max={60} on={(n) => setStart({ ...start, foxes: n })} />
        <p className={`msg ${gone ? 'error' : 'ok'}`} data-testid="sim-verdict">{gone ? `The ${gone} die out. A world with one species missing is not stable. Try different numbers.` : 'Both species survive. Notice how the fox numbers follow the rabbits, a little later.'}</p>
      </section>
    </>
  );
}

const Inline = ({ onExit, children }: { onExit: () => void; children: React.ReactNode }) => <div><button className="ghost small" onClick={onExit}>← Back to lessons</button>{children}</div>;

export const EXTRA_LABS: ExtraLab[] = [
  { key: 'social', name: 'Social', emoji: '👋', min: '7-12', render: (c) => <Social band={c.band} onExit={c.onExit} /> },
  { key: 'marketplace', name: 'Marketplace', emoji: '🛒', min: 'adult', render: (c) => <Marketplace onExit={c.onExit} /> },
  { key: 'ventures', name: 'Ventures', emoji: '🌱', min: 'adult', render: (c) => <Ventures onExit={c.onExit} /> },
  { key: 'clubs', name: 'Clubs', emoji: '👥', min: '7-12', render: (c) => <Inline onExit={c.onExit}><Clubs /></Inline> },
  { key: 'market-agents', name: 'AI agents', emoji: '🤖', min: 'adult', render: (c) => <Inline onExit={c.onExit}><Agents /></Inline> },
  { key: 'investors', name: 'Investors', emoji: '🤝', min: 'adult', render: (c) => <Inline onExit={c.onExit}><Investors /></Inline> },
  { key: 'talent', name: 'Talent', emoji: '💼', min: 'adult', render: (c) => <Inline onExit={c.onExit}><Talent /></Inline> },
  { key: 'cyber-range', name: 'Cyber range', emoji: '🛡️', min: '7-12', render: (c) => <CyberRange band={c.band} onExit={c.onExit} /> },
  { key: 'mobile-studio', name: 'Mobile studio', emoji: '📱', min: '7-12', render: (c) => <MobileStudio {...c} /> },
  { key: 'xr-studio', name: 'XR studio', emoji: '🥽', min: '7-12', render: (c) => <XrLab {...c} /> },
  { key: 'simulation-lab', name: 'Simulation lab', emoji: '🦊', min: '7-12', render: (c) => <SimLab {...c} /> },
  { key: 'circuit-lab', name: 'Circuit lab', emoji: '🔌', min: '7-12', render: (c) => <CircuitLab onExit={c.onExit} /> },
  { key: 'iot-lab', name: 'IoT lab', emoji: '🌾', min: '13-17', render: (c) => <IotLab {...c} /> },
  { key: 'cloud-lab', name: 'Cloud lab', emoji: '☁️', min: '13-17', render: (c) => <CloudLab {...c} /> },
  { key: 'devops-lab', name: 'DevOps lab', emoji: '🔧', min: '13-17', render: (c) => <DevopsLab {...c} /> },
  { key: 'blockchain-lab', name: 'Blockchain lab', emoji: '⛓️', min: '13-17', render: (c) => <ChainLab {...c} /> },
  { key: 'startup-studio', name: 'Startup studio', emoji: '🚀', min: '13-17', render: (c) => <StartupStudio {...c} /> },
  { key: 'product-studio', name: 'Product studio', emoji: '🧭', min: '13-17', render: (c) => <ProductStudio {...c} /> },
];
