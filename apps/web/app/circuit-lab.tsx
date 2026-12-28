'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { DEFAULT_VALUE, LED_VF, PALETTE, TERMINALS, example, newState, ohms, run, simulate, type ExampleName, type Kind, type LedColor, type Part, type Result, type SimState, type Wire } from '../lib/circuit';

const W = 80, H = 40, GRID = 20, KEY = 'desloop.circuit', DONE = 'desloop.circuit.done';
const PIN: Record<Kind, Record<string, [number, number]>> = {
  battery: { '+': [0, 20], '-': [W, 20] }, resistor: { a: [0, 20], b: [W, 20] }, rheostat: { a: [0, 20], b: [W, 20] }, ldr: { a: [0, 20], b: [W, 20] }, led: { a: [0, 20], k: [W, 20] },
  button: { a: [0, 20], b: [W, 20] }, switch: { a: [0, 20], b: [W, 20] }, buzzer: { '+': [0, 20], '-': [W, 20] }, capacitor: { a: [0, 20], b: [W, 20] },
  and: { a: [0, 10], b: [0, 30], y: [W, 20] }, or: { a: [0, 10], b: [0, 30], y: [W, 20] }, not: { a: [0, 20], y: [W, 20] }, npn: { c: [W, 6], b: [0, 20], e: [W, 34] },
  clock: { y: [W, 20] }, seq: { clk: [0, 20], q0: [W, 6], q1: [W, 20], q2: [W, 34] },
};
const COLOR: Record<LedColor, string> = { red: '#ef4444', yellow: '#facc15', green: '#22c55e', blue: '#3b82f6' };
const split = (pin: string): [string, string] => [pin.slice(0, pin.indexOf('.')), pin.slice(pin.indexOf('.') + 1)];
const pinXY = (parts: Part[], pin: string): [number, number] | null => { const [id, t] = split(pin); const p = parts.find((x) => x.id === id); const o = p && PIN[p.kind][t]; return p && o ? [p.x + o[0], p.y + o[1]] : null; };
const nameOf = (k: Kind) => PALETTE.find((p) => p.kind === k)?.name ?? k;
const fmtV = (v: number) => `${v.toFixed(2)} V`;
const fmtA = (a: number) => `${Math.abs(a * 1000) < 100 ? (a * 1000).toFixed(1) : (a * 1000).toFixed(0)} mA`;
const fmtR = (r: number) => (r >= 1000 ? `${r / 1000} kΩ` : `${Math.round(r)} Ω`);
const STEP = 0.025;

type Test = (p: Part[], w: Wire[]) => string | null; // null means done; otherwise the reason it is not done yet
const has = (p: Part[], k: Kind) => p.some((x) => x.kind === k);
const need = (p: Part[], ...ks: [Kind, string][]) => { for (const [k, say] of ks) if (!has(p, k)) return say; return null; };
const setOn = (p: Part[], id: string, on: boolean) => p.map((x) => (x.id === id ? { ...x, on } : x));

/** Challenges are checked by running the real solver, so there is no way to fake an answer. A test explains what is missing. */
const CHALLENGES: { id: string; title: string; hint: string; test: Test }[] = [
  { id: 'light', title: 'Light an LED safely', hint: 'Battery, resistor and LED in one closed loop. Without the resistor the LED burns out.',
    test: (p, w) => need(p, ['battery', 'Add a battery.'], ['led', 'Add an LED.']) ?? (() => { const r = simulate(p, w); const led = p.find((x) => x.kind === 'led' && (r.lit[x.id] ?? 0) > 0.05); return r.burnt.length ? 'An LED would burn out. Put a resistor in the same loop.' : led ? null : 'The LED is dark. Is the loop closed from + through the LED and back to − the right way round? (The cathode side goes toward −.)'; })() },
  { id: 'button', title: 'A light that works only while you hold a button', hint: 'Put a push button in the loop. Hold the button in the lab to test it.',
    test: (p, w) => need(p, ['button', 'Add a push button.'], ['led', 'Add an LED.']) ?? (() => { const b = p.find((x) => x.kind === 'button')!; const off = simulate(setOn(p, b.id, false), w), on = simulate(setOn(p, b.id, true), w); const led = p.find((x) => x.kind === 'led')!;
      if (on.burnt.length) return 'An LED would burn out. Add a resistor.'; if ((off.lit[led.id] ?? 0) > 0) return 'The LED is lit even when the button is not pressed. Put the button in the same loop as the LED.'; return (on.lit[led.id] ?? 0) > 0.05 ? null : 'The LED does not light when the button is held.'; })() },
  { id: 'divider', title: 'Make 3 volts from a 9 volt battery', hint: 'Two resistors in a row across the battery. The voltage splits in proportion to the ohms: 1 kΩ on top and 2 kΩ below gives 3 V across the lower one. Set the battery to 9 V.',
    test: (p, w) => need(p, ['battery', 'Add a battery.']) ?? (() => { const r = simulate(p, w); if (p.filter((x) => x.kind === 'resistor').length < 2) return 'Add two resistors in a row.'; if (r.short) return 'Short circuit. Add resistors.'; const hit = p.filter((x) => x.kind === 'resistor').some((x) => Math.abs(Math.abs((r.volt[`${x.id}.a`] ?? 0) - (r.volt[`${x.id}.b`] ?? 0)) - 3) < 0.15 && Math.abs(r.current[x.id] ?? 0) > 1e-5); return hit ? null : 'No resistor has 3 V across it yet. Tap a resistor to see its volts. Is the battery 9 V?'; })() },
  { id: 'and', title: 'Light an LED only when two switches are both on', hint: 'Use an AND gate. Each switch goes to one input, and the gate output goes to a resistor and then the LED. The switches need the battery + on their other side.',
    test: (p, w) => need(p, ['and', 'Add an AND gate.'], ['led', 'Add an LED.']) ?? (() => { const sw = p.filter((x) => x.kind === 'switch'); if (sw.length < 2) return 'Add two switches.'; const led = p.find((x) => x.kind === 'led')!; const go = (a: boolean, b: boolean) => simulate(setOn(setOn(p, sw[0].id, a), sw[1].id, b), w).lit[led.id] ?? 0;
      if (go(true, true) <= 0.05) return 'With both switches on the LED is still dark. Check the wires from the switches to the gate and from the gate to the LED.'; return [[false, false], [true, false], [false, true]].every(([a, b]) => go(a, b) === 0) ? null : 'The LED lights when only one switch is on. Each switch should go to a different input of the gate.'; })() },
  { id: 'night', title: 'A night light: on in the dark, off in daylight', hint: 'A resistor from + to the transistor base, the light sensor from the base to −, and the LED with its resistor on the collector side. Darkness makes the sensor resist more, which turns the transistor on. Slide the sensor from 0% to 100% to test.',
    test: (p, w) => need(p, ['ldr', 'Add a light sensor.'], ['npn', 'Add a transistor.'], ['led', 'Add an LED.']) ?? (() => { const l = p.find((x) => x.kind === 'ldr')!, led = p.find((x) => x.kind === 'led')!; const at = (v: number) => simulate(p.map((x) => (x.id === l.id ? { ...x, value: v } : x)), w);
      if (at(0).burnt.length) return 'An LED would burn out. Add a resistor.'; if ((at(0).lit[led.id] ?? 0) <= 0.05) return 'In the dark (sensor 0%) the LED is off. The sensor should feed the transistor base.'; return (at(100).lit[led.id] ?? 0) === 0 ? null : 'In bright light the LED is still on. Put the sensor between the base and −.'; })() },
  { id: 'blink', title: 'Make an LED blink', hint: 'A clock pulses its output on and off. Wire it through a resistor to an LED, then press Run.',
    test: (p, w) => need(p, ['clock', 'Add a clock.'], ['led', 'Add an LED.']) ?? (() => { const led = p.find((x) => x.kind === 'led')!; let on = false, off = false, burn = false; run(p, w, 3, 0.05, (r) => { if ((r.lit[led.id] ?? 0) > 0.05) on = true; else off = true; if (r.burnt.length) burn = true; }); return burn ? 'An LED would burn out. Add a resistor.' : on && off ? null : on ? 'The LED never goes off. Does the clock output feed it?' : 'The LED never lights. Wire the clock to the LED through a resistor, with the LED returning to −.'; })() },
  { id: 'rc', title: 'Charge a capacitor to over 4 volts', hint: 'Battery, a switch, a resistor and a capacitor in a loop. Turn the switch on and press Run: it fills up slowly. A bigger resistor or capacitor takes longer.',
    test: (p, w) => need(p, ['battery', 'Add a battery.'], ['capacitor', 'Add a capacitor.']) ?? (() => { const sw = p.filter((x) => x.kind === 'switch'); const closed = sw.reduce((acc, s) => setOn(acc, s.id, true), p); const cap = p.find((x) => x.kind === 'capacitor')!; const r = run(closed, w, 6, 0.05); return (r.cap[cap.id] ?? 0) > 4 ? null : 'The capacitor did not reach 4 V in 6 seconds. Close the loop through a resistor, and turn the switch on.'; })() },
  { id: 'traffic', title: 'A traffic light: red, yellow, green, one at a time', hint: 'A clock feeds the traffic sequencer. Each of its three outputs goes through a resistor to its own LED. Press Run.',
    test: (p, w) => need(p, ['clock', 'Add a clock.'], ['seq', 'Add the traffic sequencer.']) ?? (() => { const leds = p.filter((x) => x.kind === 'led'); if (leds.length < 3) return 'Add three LEDs.'; const seen = new Set<string>(); let overlap = false, burn = false; run(p, w, 7, 0.05, (r) => { const lit = leds.filter((l) => (r.lit[l.id] ?? 0) > 0.05); lit.forEach((l) => seen.add(l.id)); if (lit.length > 1) overlap = true; if (r.burnt.length) burn = true; });
      return burn ? 'An LED would burn out. Add resistors.' : overlap ? 'Two LEDs are on together. Each LED should have its own output of the sequencer.' : seen.size >= 3 ? null : 'Not every LED lights in turn. Wire q0, q1 and q2 each to its own resistor and LED, and the clock to clk.'; })() },
];

function snapshot(parts: Part[], wires: Wire[], res: Result): string {
  const xs = parts.flatMap((p) => [p.x, p.x + W]), ys = parts.flatMap((p) => [p.y, p.y + H]);
  const x0 = Math.min(...xs, 0) - 20, y0 = Math.min(...ys, 0) - 20, vw = Math.max(...xs, 200) - x0 + 20, vh = Math.max(...ys, 100) - y0 + 20;
  const lines = wires.map((w) => { const a = pinXY(parts, w.a), b = pinXY(parts, w.b); return a && b ? `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#475569" stroke-width="3"/>` : ''; }).join('');
  const label = (p: Part) => (p.kind === 'battery' ? `${p.value} V` : ['resistor', 'rheostat'].includes(p.kind) ? fmtR(p.value) : p.kind === 'capacitor' ? `${p.value} µF` : p.kind === 'clock' ? `${p.value} Hz` : '');
  const boxes = parts.map((p) => `<g><rect x="${p.x}" y="${p.y}" width="${W}" height="${H}" rx="8" fill="#fff" stroke="#6366f1" stroke-width="2"/><text x="${p.x + W / 2}" y="${p.y + 17}" font-size="10" text-anchor="middle" font-family="sans-serif">${nameOf(p.kind).replace(/[<>&]/g, '')}</text>${p.kind === 'led' ? `<circle cx="${p.x + W / 2}" cy="${p.y + 28}" r="7" fill="${COLOR[p.color ?? 'red']}" opacity="${0.2 + 0.8 * (res.lit[p.id] ?? 0)}"/>` : `<text x="${p.x + W / 2}" y="${p.y + 31}" font-size="10" text-anchor="middle" font-family="sans-serif">${label(p)}</text>`}</g>`).join('');
  // The circuit itself rides along as base64 in a comment, so it can be opened again. The whole file must stay under the 20,000 character limit.
  const json = btoa(unescape(encodeURIComponent(JSON.stringify({ parts: parts.map(({ id, kind, x, y, value, on, color }) => ({ id, kind, x, y, value, on, color })), wires }))));
  const head = `<body style="margin:0;background:#f8fafc"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${vw} ${vh}" width="100%">`;
  const tail = `</svg><!--desloop-circuit:${json}--></body>`;
  const full = head + lines + boxes + tail;
  return full.length <= 19_500 ? full : head + lines + tail; // a very big circuit drops the part labels, never the circuit data
}

/** A starting example does not count as the learner's own work, so only a change to the wiring (not a switch flick) counts. */
const structureOf = (p: Part[], w: Wire[]) => JSON.stringify({ k: p.map((x) => `${x.id}:${x.kind}`).sort(), w: w.map((x) => [x.a, x.b].sort().join('~')).sort() });

/** Wire up real parts on a virtual breadboard, press Run to let time pass, and read the volts and milliamps. Runs in the browser, so it works offline. */
export function CircuitLab({ onExit }: { onExit: () => void }) {
  const [parts, setParts] = useState<Part[]>([]); const [wires, setWires] = useState<Wire[]>([]);
  const [sel, setSel] = useState<string | null>(null); const [selWire, setSelWire] = useState<string | null>(null); const [pending, setPending] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]); const [msg, setMsg] = useState(''); const [saving, setSaving] = useState(false); const [saved, setSaved] = useState(false);
  const [why, setWhy] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false); const [speed, setSpeed] = useState(1); const [live, setLive] = useState<Result | null>(null); const [epoch, setEpoch] = useState(0);
  const svg = useRef<SVGSVGElement | null>(null); const drag = useRef<{ id: string; dx: number; dy: number } | null>(null); const baseline = useRef('');
  const sim = useRef<SimState>(newState()); const latest = useRef({ parts, wires }); latest.current = { parts, wires };

  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s?.parts) { setParts(s.parts); setWires(s.wires ?? []); } else { const e = example('led'); baseline.current = structureOf(e.parts, e.wires); setParts(e.parts); setWires(e.wires); } setDone(JSON.parse(localStorage.getItem(DONE) ?? '[]')); } catch { /* start empty */ }
  }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ parts, wires })); } catch { /* storage may be full or blocked */ } }, [parts, wires]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => { let r: Result | null = null; const { parts: p, wires: w } = latest.current; for (let i = 0; i < Math.round(speed * 2); i++) { r = simulate(p, w, { dt: STEP, state: sim.current }); sim.current = r.state; } if (r) setLive(r); }, 50);
    return () => clearInterval(timer);
  }, [running, speed]);
  const still = useMemo(() => simulate(parts, wires, { state: sim.current }), [parts, wires, epoch, running]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = running && live ? live : still;

  function runChecks(all: boolean) {
    const reasons: Record<string, string> = {}; const won: string[] = [];
    for (const c of CHALLENGES) { if (done.includes(c.id) && !all) continue; const r = c.test(parts, wires); if (r === null) { if (!done.includes(c.id)) won.push(c.id); } else reasons[c.id] = r; }
    setWhy(reasons);
    if (won.length) { const next = [...done, ...won]; setDone(next); try { localStorage.setItem(DONE, JSON.stringify(next)); } catch { /* ignore */ } setMsg(`🎉 Challenge done: ${CHALLENGES.find((c) => c.id === won[0])!.title}`); }
    else if (all) setMsg(Object.keys(reasons).length ? 'Not yet. See what each challenge still needs below.' : 'Every challenge is done. Well done!');
  }
  useEffect(() => { if (structureOf(parts, wires) === baseline.current) return; const t = setTimeout(() => runChecks(false), 350); return () => clearTimeout(t); }, [parts, wires]); // eslint-disable-line react-hooks/exhaustive-deps

  const point = (e: React.PointerEvent) => { const r = svg.current!.getBoundingClientRect(); const vb = svg.current!.viewBox.baseVal; return { x: ((e.clientX - r.left) / r.width) * vb.width, y: ((e.clientY - r.top) / r.height) * vb.height }; };
  const add = (kind: Kind) => {
    const id = `${kind}${Math.random().toString(36).slice(2, 6)}`; let x = 40, y = 40;
    while (parts.some((p) => Math.abs(p.x - x) < W + 20 && Math.abs(p.y - y) < H + 20)) { x += 120; if (x > 640) { x = 40; y += 80; } }
    setParts([...parts, { id, kind, x, y, value: DEFAULT_VALUE[kind], on: false, color: kind === 'led' ? 'red' : undefined }]); setSel(id); setSelWire(null);
  };
  const patch = (id: string, ch: Partial<Part>) => setParts((ps) => ps.map((p) => (p.id === id ? { ...p, ...ch } : p)));
  const remove = (id: string) => { setParts((ps) => ps.filter((p) => p.id !== id)); setWires((ws) => ws.filter((w) => !w.a.startsWith(`${id}.`) && !w.b.startsWith(`${id}.`))); setSel(null); };
  const clickPin = (pin: string) => {
    setSelWire(null);
    if (!pending) { setPending(pin); return; }
    if (pending === pin) { setPending(null); return; }
    if (!wires.some((w) => (w.a === pending && w.b === pin) || (w.a === pin && w.b === pending))) setWires([...wires, { id: `${pending}~${pin}`, a: pending, b: pin }]);
    setPending(null);
  };
  const resetTime = () => { sim.current = newState(); setLive(null); setEpoch((e) => e + 1); };
  const load = (name: ExampleName) => { const e = example(name); baseline.current = structureOf(e.parts, e.wires); setParts(e.parts); setWires(e.wires); setSel(null); setSelWire(null); setPending(null); setMsg(''); setWhy({}); setSaved(false); setRunning(false); resetTime(); };
  async function save() {
    if (parts.length === 0) return; setSaving(true); setMsg('');
    const q = new URLSearchParams(window.location.search); const lessonId = q.get('lesson'); const step = q.get('step'); const stepIndex = step !== null && /^\d+$/.test(step) ? Number(step) : undefined;
    try {
      await api('POST', '/projects', { tool: 'inapp', title: `Circuit with ${parts.length} parts`, code: snapshot(parts, wires, res), ...(lessonId ? { lessonId, ...(stepIndex !== undefined ? { stepIndex } : {}) } : {}) });
      setSaved(true); setMsg(lessonId ? 'Saved to your lesson and your projects. Go back to the lesson to carry on.' : 'Saved to your projects. Your parent can see it.');
    } catch (e) {
      const m = (e as Error).message ?? '';
      setMsg(/forbidden|not allowed|403/i.test(m) ? 'Only a learner account can save projects. You can still build and test here.' : /sign|auth|401/i.test(m) ? 'Please sign in again to save. Your circuit is kept on this device.' : /lot of projects/i.test(m) ? m : `Could not save just now (${m || 'no connection'}). Your circuit is kept on this device; try again.`);
    } finally { setSaving(false); }
  }
  const selected = parts.find((p) => p.id === sel) ?? null;
  const wireColor = (w: Wire) => { const v = res.volt[w.a] ?? 0; return v > 0.05 ? `hsl(${Math.max(20, 45 - v * 4)}, 90%, 50%)` : '#64748b'; };
  const maxV = Math.max(760, ...parts.map((p) => p.x + W + 40)), maxY = Math.max(420, ...parts.map((p) => p.y + H + 40));
  const timed = parts.some((p) => ['capacitor', 'clock', 'seq'].includes(p.kind));

  return (
    <div data-testid="circuit-lab">
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>🔌 Circuit lab</h2>
      <p>Add parts, then tap one pin and another to join them with a wire. Tap a part to change it. Real engineers test circuits like this before they buy parts.</p>
      <section className="card reallife"><h3>🌍 Why this matters</h3><p style={{ margin: 0 }}>Every phone charger, torch and mobile-money agent&apos;s phone is a circuit. Electricians and device repairers in Ghana read volts and milliamps all day. Ohm&apos;s law, volts ÷ ohms = amps, is how they work out the size of a part. Timers and sequencers run traffic lights and washing machines.</p></section>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
        {PALETTE.map((p) => <button key={p.kind} className="ghost small" title={p.help} onClick={() => add(p.kind)} data-testid={`add-${p.kind}`}>{p.emoji} {p.name}</button>)}
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '8px 0', alignItems: 'center' }}>
        <label>Start from <select defaultValue="" onChange={(e) => { if (e.target.value) load(e.target.value as ExampleName); e.target.value = ''; }} data-testid="circuit-example"><option value="">an example…</option><option value="led">LED with a resistor</option><option value="divider">Voltage divider</option><option value="and">Two switches and an AND gate</option><option value="nightlight">Night light</option><option value="blink">Blinking LED</option><option value="rc">Capacitor charging</option><option value="traffic">Traffic light</option></select></label>
        <button className="ghost small" onClick={() => { setParts([]); setWires([]); setSel(null); setSelWire(null); setPending(null); setSaved(false); resetTime(); }}>Clear</button>
        <button className="small" onClick={save} disabled={saving || parts.length === 0} data-testid="circuit-save">{saving ? 'Saving…' : saved ? '✅ Saved. Save again' : '💾 Save to my projects'}</button>
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '8px 0', alignItems: 'center' }} data-testid="circuit-clock">
        <button className={running ? '' : 'ghost'} onClick={() => setRunning(!running)} data-testid="circuit-run">{running ? '⏸ Pause' : '▶ Run'}</button>
        <button className="ghost small" onClick={resetTime} data-testid="circuit-reset-time">⟲ Reset time</button>
        <label>Speed <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}><option value={1}>Normal</option><option value={3}>3× faster</option><option value={10}>10× faster</option></select></label>
        <span className="chip" data-testid="circuit-time">⏱ {res.time.toFixed(1)} s</span>
        {timed && !running && <span className="note">This circuit has time in it. Press Run.</span>}
      </div>
      {!res.hasBattery && parts.length > 0 && <p className="note">Add a battery to give the circuit power. Its minus side is the 0 V line for everything.</p>}
      {res.short && <p className="error" role="alert">⚠️ Short circuit! The battery has nothing but wire to push through. Add a resistor.</p>}
      {res.burnt.length > 0 && <p className="error" role="alert">💥 An LED is carrying too much current and would burn out. Add a resistor in the same loop (try 220 Ω).</p>}
      {!res.converged && <p className="note">This circuit is flipping back and forth. Check the loops around the transistor.</p>}
      {msg && <p className="note" role="status" data-testid="circuit-msg">{msg}</p>}
      <div style={{ overflowX: 'auto', borderRadius: 12 }}>
        <svg ref={svg} viewBox={`0 0 ${maxV} ${maxY}`} style={{ width: '100%', minWidth: 720, background: '#f8fafc', border: '2px solid var(--line)', borderRadius: 12, touchAction: 'none' }} data-testid="circuit-canvas"
          onPointerDown={() => { setSelWire(null); }}
          onPointerMove={(e) => { if (!drag.current) return; const pt = point(e); patch(drag.current.id, { x: Math.max(0, Math.round((pt.x - drag.current.dx) / GRID) * GRID), y: Math.max(0, Math.round((pt.y - drag.current.dy) / GRID) * GRID) }); }}
          onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}>
          {Array.from({ length: 40 }, (_, i) => <line key={`gx${i}`} x1={i * 40} y1={0} x2={i * 40} y2={1200} stroke="#e2e8f0" strokeWidth={1} />)}
          {Array.from({ length: 30 }, (_, i) => <line key={`gy${i}`} x1={0} y1={i * 40} x2={1600} y2={i * 40} stroke="#e2e8f0" strokeWidth={1} />)}
          {wires.map((w) => { const a = pinXY(parts, w.a), b = pinXY(parts, w.b); if (!a || !b) return null; return (
            <g key={w.id} onPointerDown={(e) => { e.stopPropagation(); setSelWire(w.id); setSel(null); }} style={{ cursor: 'pointer' }} data-testid="wire">
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="transparent" strokeWidth={16} />
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={selWire === w.id ? '#4f46e5' : wireColor(w)} strokeWidth={selWire === w.id ? 7 : 5} strokeLinecap="round" />
            </g>); })}
          {parts.map((p) => {
            const lit = res.lit[p.id] ?? 0; const I = res.current[p.id]; const dv = (a: string, b: string) => (res.volt[`${p.id}.${a}`] ?? 0) - (res.volt[`${p.id}.${b}`] ?? 0);
            const [ta, tb] = TERMINALS[p.kind];
            const note = p.kind === 'battery' ? `${p.value} V` : ['resistor', 'rheostat', 'ldr'].includes(p.kind) ? `${fmtV(Math.abs(dv(ta, tb)))} · ${fmtA(I)}` : p.kind === 'led' ? (res.burnt.includes(p.id) ? '💥' : fmtA(I))
              : ['and', 'or', 'not'].includes(p.kind) ? `out ${res.gate[p.id] ?? 0}` : p.kind === 'npn' ? (Math.abs(I) > 0.0001 ? `${fmtA(I)} ON` : 'off') : p.kind === 'capacitor' ? `${fmtV(res.cap[p.id] ?? 0)} · ${p.value} µF` : p.kind === 'clock' ? `${p.value} Hz ${res.gate[p.id] ? '●' : '○'}` : p.kind === 'seq' ? `step ${res.step[p.id] ?? 0}` : '';
            return (
              <g key={p.id} data-testid={`part-${p.kind}`}>
                <rect x={p.x} y={p.y} width={W} height={H} rx={8} fill={sel === p.id ? '#eef2ff' : '#fff'} stroke={sel === p.id ? '#4f46e5' : '#6366f1'} strokeWidth={2} style={{ cursor: 'grab' }}
                  onPointerDown={(e) => { e.stopPropagation(); const pt = point(e); drag.current = { id: p.id, dx: pt.x - p.x, dy: pt.y - p.y }; setSel(p.id); setSelWire(null); }} />
                <text x={p.x + W / 2} y={p.y + 16} fontSize={11} textAnchor="middle" pointerEvents="none" fontWeight={700}>{PALETTE.find((x) => x.kind === p.kind)?.emoji} {nameOf(p.kind).split(' ')[0]}</text>
                <text x={p.x + W / 2} y={p.y + 32} fontSize={10} textAnchor="middle" pointerEvents="none" fill="#475569">{note}</text>
                {p.kind === 'led' && <circle cx={p.x + W / 2} cy={p.y - 10} r={9} fill={COLOR[p.color ?? 'red']} opacity={0.15 + 0.85 * lit} pointerEvents="none" style={{ filter: lit > 0.3 ? `drop-shadow(0 0 ${6 + 10 * lit}px ${COLOR[p.color ?? 'red']})` : undefined }} />}
                {p.kind === 'buzzer' && res.sounding[p.id] && <text x={p.x + W / 2} y={p.y - 6} fontSize={18} textAnchor="middle" pointerEvents="none">🔊</text>}
                {p.kind === 'seq' && [0, 1, 2].map((i) => <circle key={i} cx={p.x + 22 + i * 18} cy={p.y - 10} r={6} fill={(res.step[p.id] ?? 0) === i ? ['#ef4444', '#facc15', '#22c55e'][i] : '#cbd5e1'} pointerEvents="none" />)}
                {(p.kind === 'button' || p.kind === 'switch') && <g style={{ cursor: 'pointer' }} data-testid={`toggle-${p.id}`}
                  onPointerDown={(e) => { e.stopPropagation(); if (p.kind === 'button') patch(p.id, { on: true }); else patch(p.id, { on: !p.on }); }}
                  onPointerUp={() => { if (p.kind === 'button') patch(p.id, { on: false }); }} onPointerLeave={() => { if (p.kind === 'button' && p.on) patch(p.id, { on: false }); }}>
                  <circle cx={p.x + W / 2} cy={p.y - 12} r={16} fill={p.on ? '#22c55e' : '#cbd5e1'} stroke="#334155" strokeWidth={2} /><text x={p.x + W / 2} y={p.y - 8} fontSize={11} textAnchor="middle" pointerEvents="none">{p.on ? 'ON' : 'off'}</text>
                </g>}
                {TERMINALS[p.kind].map((t) => { const [dx, dy] = PIN[p.kind][t]; const pin = `${p.id}.${t}`; return (
                  <g key={t} onPointerDown={(e) => { e.stopPropagation(); clickPin(pin); }} style={{ cursor: 'crosshair' }} data-testid={`pin-${pin}`}>
                    <circle cx={p.x + dx} cy={p.y + dy} r={16} fill="transparent" />
                    <circle cx={p.x + dx} cy={p.y + dy} r={pending === pin ? 8 : 6} fill={pending === pin ? '#f97316' : '#1e293b'} /><title>{`${nameOf(p.kind)} ${t}${res.hasBattery ? `: ${fmtV(res.volt[pin] ?? 0)}` : ''}`}</title>
                  </g>); })}
              </g>
            );
          })}
        </svg>
      </div>
      {pending && <p className="note">Now tap the pin you want to join it to. Tap the same pin again to cancel.</p>}
      {selWire && <p className="note">Wire selected. <button className="ghost small" onClick={() => { setWires(wires.filter((w) => w.id !== selWire)); setSelWire(null); }} data-testid="wire-delete">Remove this wire</button></p>}
      {selected && (
        <section className="card" data-testid="circuit-props">
          <h3>{PALETTE.find((x) => x.kind === selected.kind)?.emoji} {nameOf(selected.kind)}</h3>
          <p className="note">{PALETTE.find((x) => x.kind === selected.kind)?.help}</p>
          {selected.kind === 'battery' && <label>Volts <select value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })} data-testid="battery-value">{[1.5, 3, 5, 9, 12].map((v) => <option key={v} value={v}>{v} V</option>)}</select></label>}
          {selected.kind === 'resistor' && <label>Ohms <select value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })} data-testid="res-value">{[100, 220, 330, 470, 1000, 2000, 4700, 10000, 100000].map((v) => <option key={v} value={v}>{fmtR(v)}</option>)}</select></label>}
          {selected.kind === 'rheostat' && <label>Turn the dimmer: {fmtR(selected.value)} <input type="range" min={10} max={10000} step={10} value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })} /></label>}
          {selected.kind === 'ldr' && <label>Light on the sensor: {selected.value}% <input type="range" min={0} max={100} value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })} data-testid="ldr-light" /></label>}
          {selected.kind === 'led' && <label>Colour <select value={selected.color ?? 'red'} onChange={(e) => patch(selected.id, { color: e.target.value as LedColor })}>{(Object.keys(LED_VF) as LedColor[]).map((c) => <option key={c} value={c}>{c} (needs {LED_VF[c]} V)</option>)}</select></label>}
          {selected.kind === 'capacitor' && <label>Size <select value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })}>{[10, 47, 100, 470, 1000].map((v) => <option key={v} value={v}>{v} µF</option>)}</select></label>}
          {selected.kind === 'clock' && <label>Pulses per second <select value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })}>{[0.5, 1, 2, 4].map((v) => <option key={v} value={v}>{v} Hz</option>)}</select></label>}
          {['resistor', 'rheostat', 'ldr'].includes(selected.kind) && res.hasBattery && (() => { const r = res.current[selected.id]; const v = Math.abs((res.volt[`${selected.id}.a`] ?? 0) - (res.volt[`${selected.id}.b`] ?? 0)); const ohm = v > 0.001 && Math.abs(r) > 1e-7 ? v / Math.abs(r) : null; return ohm ? <p>Ohm&apos;s law: {ohms(v, ohm).text}</p> : null; })()}
          <button className="ghost small" onClick={() => remove(selected.id)} data-testid="circuit-delete">Delete this part</button>
        </section>
      )}
      <section className="card" data-testid="circuit-challenges">
        <h3>🏆 Challenges ({done.length}/{CHALLENGES.length})</h3>
        <button className="ghost small" onClick={() => runChecks(true)} data-testid="circuit-check">Check my circuit</button>
        <ul style={{ listStyle: 'none', padding: 0 }}>{CHALLENGES.map((c) => (
          <li key={c.id} style={{ margin: '10px 0' }} data-testid={`challenge-${c.id}`}>{done.includes(c.id) ? '✅' : '⬜'} <b>{c.title}</b><br /><small>{c.hint}</small>
            {!done.includes(c.id) && why[c.id] && <><br /><small style={{ color: '#b91c1c' }}>Not yet: {why[c.id]}</small></>}</li>))}
        </ul>
      </section>
    </div>
  );
}
