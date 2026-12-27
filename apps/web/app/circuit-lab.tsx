'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { DEFAULT_VALUE, LED_VF, PALETTE, TERMINALS, example, ohms, simulate, type Kind, type LedColor, type Part, type Result, type Wire } from '../lib/circuit';

const W = 80, H = 40, GRID = 20, KEY = 'desloop.circuit', DONE = 'desloop.circuit.done';
const PIN: Record<Kind, Record<string, [number, number]>> = {
  battery: { '+': [0, 20], '-': [W, 20] }, resistor: { a: [0, 20], b: [W, 20] }, rheostat: { a: [0, 20], b: [W, 20] }, ldr: { a: [0, 20], b: [W, 20] }, led: { a: [0, 20], k: [W, 20] },
  button: { a: [0, 20], b: [W, 20] }, switch: { a: [0, 20], b: [W, 20] }, buzzer: { '+': [0, 20], '-': [W, 20] },
  and: { a: [0, 10], b: [0, 30], y: [W, 20] }, or: { a: [0, 10], b: [0, 30], y: [W, 20] }, not: { a: [0, 20], y: [W, 20] }, npn: { c: [W, 6], b: [0, 20], e: [W, 34] },
};
const COLOR: Record<LedColor, string> = { red: '#ef4444', yellow: '#facc15', green: '#22c55e', blue: '#3b82f6' };
const pinXY = (parts: Part[], pin: string): [number, number] | null => {
  const [id, t] = [pin.slice(0, pin.indexOf('.')), pin.slice(pin.indexOf('.') + 1)]; const p = parts.find((x) => x.id === id); const o = p && PIN[p.kind][t];
  return p && o ? [p.x + o[0], p.y + o[1]] : null;
};
const nameOf = (k: Kind) => PALETTE.find((p) => p.kind === k)?.name ?? k;
const fmtV = (v: number) => `${v.toFixed(2)} V`;
const fmtA = (a: number) => `${Math.abs(a * 1000) < 100 ? (a * 1000).toFixed(1) : (a * 1000).toFixed(0)} mA`;
const fmtR = (r: number) => (r >= 1000 ? `${r / 1000} kΩ` : `${Math.round(r)} Ω`);

/** Challenges are checked by running the real solver, so there is no way to fake an answer. */
const CHALLENGES: { id: string; title: string; hint: string; check: (p: Part[], w: Wire[]) => boolean }[] = [
  { id: 'light', title: 'Light an LED safely', hint: 'Battery, resistor, LED, in a loop. Without the resistor the LED burns out.', check: (p, w) => { const r = simulate(p, w); return r.burnt.length === 0 && p.some((x) => x.kind === 'led' && (r.lit[x.id] ?? 0) > 0.2); } },
  { id: 'button', title: 'A light that works only while you hold a button', hint: 'Put a push button in the loop. Hold it in the lab to test.', check: (p, w) => { const b = p.find((x) => x.kind === 'button'); if (!b) return false; const off = simulate(p.map((x) => (x.id === b.id ? { ...x, on: false } : x)), w), on = simulate(p.map((x) => (x.id === b.id ? { ...x, on: true } : x)), w); return p.some((x) => x.kind === 'led' && (off.lit[x.id] ?? 0) === 0 && (on.lit[x.id] ?? 0) > 0.2) && on.burnt.length === 0; } },
  { id: 'divider', title: 'Make 3 volts from a 9 volt battery', hint: 'Two resistors in a row: the voltage splits in proportion to the ohms.', check: (p, w) => { const r = simulate(p, w); return p.filter((x) => x.kind === 'resistor').some((x) => Math.abs((r.volt[`${x.id}.a`] ?? 0) - (r.volt[`${x.id}.b`] ?? 0) - 3) < 0.15) && !r.short; } },
  { id: 'and', title: 'Light an LED only when two switches are both on', hint: 'Use an AND gate. Its output goes to a resistor and an LED.', check: (p, w) => { const sw = p.filter((x) => x.kind === 'switch'); if (sw.length < 2 || !p.some((x) => x.kind === 'and')) return false; const led = p.find((x) => x.kind === 'led'); if (!led) return false; const run = (a: boolean, b: boolean) => simulate(p.map((x) => (x.id === sw[0].id ? { ...x, on: a } : x.id === sw[1].id ? { ...x, on: b } : x)), w); return (run(true, true).lit[led.id] ?? 0) > 0.2 && [[false, false], [true, false], [false, true]].every(([a, b]) => (run(a, b).lit[led.id] ?? 0) === 0); } },
  { id: 'night', title: 'A night light: on in the dark, off in daylight', hint: 'A light sensor and a transistor. Darkness makes the sensor resist more.', check: (p, w) => { const l = p.find((x) => x.kind === 'ldr'), led = p.find((x) => x.kind === 'led'); if (!l || !led || !p.some((x) => x.kind === 'npn')) return false; const at = (v: number) => simulate(p.map((x) => (x.id === l.id ? { ...x, value: v } : x)), w); return (at(0).lit[led.id] ?? 0) > 0.2 && (at(100).lit[led.id] ?? 0) === 0 && at(0).burnt.length === 0; } },
];

function snapshot(parts: Part[], wires: Wire[], res: Result): string {
  const xs = parts.flatMap((p) => [p.x, p.x + W]), ys = parts.flatMap((p) => [p.y, p.y + H]);
  const x0 = Math.min(...xs, 0) - 20, y0 = Math.min(...ys, 0) - 20, vw = Math.max(...xs, 200) - x0 + 20, vh = Math.max(...ys, 100) - y0 + 20;
  const lines = wires.map((w) => { const a = pinXY(parts, w.a), b = pinXY(parts, w.b); return a && b ? `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#475569" stroke-width="3"/>` : ''; }).join('');
  const boxes = parts.map((p) => `<g><rect x="${p.x}" y="${p.y}" width="${W}" height="${H}" rx="8" fill="#fff" stroke="#6366f1" stroke-width="2"/><text x="${p.x + W / 2}" y="${p.y + 17}" font-size="10" text-anchor="middle" font-family="sans-serif">${nameOf(p.kind).replace(/[<>&]/g, '')}</text>${p.kind === 'led' ? `<circle cx="${p.x + W / 2}" cy="${p.y + 28}" r="7" fill="${COLOR[p.color ?? 'red']}" opacity="${0.2 + 0.8 * (res.lit[p.id] ?? 0)}"/>` : `<text x="${p.x + W / 2}" y="${p.y + 31}" font-size="10" text-anchor="middle" font-family="sans-serif">${p.kind === 'battery' ? `${p.value} V` : ['resistor', 'rheostat'].includes(p.kind) ? fmtR(p.value) : ''}</text>`}</g>`).join('');
  const json = btoa(unescape(encodeURIComponent(JSON.stringify({ parts, wires }))));
  return `<body style="margin:0;background:#f8fafc"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${vw} ${vh}" width="100%">${lines}${boxes}</svg><!--desloop-circuit:${json}--></body>`;
}

/** Wire up real parts on a virtual breadboard and see the volts and milliamps. Runs in the browser, so it works offline. */
export function CircuitLab({ onExit }: { onExit: () => void }) {
  const [parts, setParts] = useState<Part[]>([]); const [wires, setWires] = useState<Wire[]>([]);
  const [sel, setSel] = useState<string | null>(null); const [pending, setPending] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]); const [msg, setMsg] = useState(''); const [saving, setSaving] = useState(false);
  const svg = useRef<SVGSVGElement | null>(null); const drag = useRef<{ id: string; dx: number; dy: number } | null>(null); const baseline = useRef('');
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s?.parts) { setParts(s.parts); setWires(s.wires ?? []); } else { const e = example('led'); baseline.current = JSON.stringify(e); setParts(e.parts); setWires(e.wires); } setDone(JSON.parse(localStorage.getItem(DONE) ?? '[]')); } catch { /* start empty */ }
  }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ parts, wires })); } catch { /* storage may be full or blocked */ } }, [parts, wires]);
  const res = useMemo(() => simulate(parts, wires), [parts, wires]);
  useEffect(() => {
    if (JSON.stringify({ parts, wires }) === baseline.current) return; // a starting example does not count as the learner's own work
    const won = CHALLENGES.filter((c) => !done.includes(c.id) && c.check(parts, wires)).map((c) => c.id);
    if (won.length) { const next = [...done, ...won]; setDone(next); try { localStorage.setItem(DONE, JSON.stringify(next)); } catch { /* ignore */ } setMsg(`🎉 Challenge done: ${CHALLENGES.find((c) => c.id === won[0])!.title}`); }
  }, [parts, wires, done]);

  const point = (e: React.PointerEvent) => { const r = svg.current!.getBoundingClientRect(); const vb = svg.current!.viewBox.baseVal; return { x: ((e.clientX - r.left) / r.width) * vb.width, y: ((e.clientY - r.top) / r.height) * vb.height }; };
  const add = (kind: Kind) => {
    const id = `${kind}${Math.random().toString(36).slice(2, 6)}`; let x = 40, y = 40;
    while (parts.some((p) => Math.abs(p.x - x) < W && Math.abs(p.y - y) < H)) { x += 100; if (x > 600) { x = 40; y += 60; } }
    setParts([...parts, { id, kind, x, y, value: DEFAULT_VALUE[kind], on: false, color: kind === 'led' ? 'red' : undefined }]); setSel(id);
  };
  const patch = (id: string, ch: Partial<Part>) => setParts((ps) => ps.map((p) => (p.id === id ? { ...p, ...ch } : p)));
  const remove = (id: string) => { setParts((ps) => ps.filter((p) => p.id !== id)); setWires((ws) => ws.filter((w) => !w.a.startsWith(`${id}.`) && !w.b.startsWith(`${id}.`))); setSel(null); };
  const clickPin = (pin: string) => {
    if (!pending) { setPending(pin); return; }
    if (pending === pin) { setPending(null); return; }
    if (!wires.some((w) => (w.a === pending && w.b === pin) || (w.a === pin && w.b === pending))) setWires([...wires, { id: `${pending}~${pin}`, a: pending, b: pin }]);
    setPending(null);
  };
  const load = (name: 'led' | 'divider' | 'and' | 'nightlight') => { const e = example(name); baseline.current = JSON.stringify(e); setParts(e.parts); setWires(e.wires); setSel(null); setPending(null); setMsg(''); };
  async function save() {
    if (parts.length === 0) return; setSaving(true); setMsg('');
    try { await api('POST', '/projects', { tool: 'inapp', title: `Circuit with ${parts.length} parts`, code: snapshot(parts, wires, res) }); setMsg('Saved to your projects. Your parent can see it.'); } catch { setMsg('Could not save just now. Your circuit is still here.'); } finally { setSaving(false); }
  }
  const selected = parts.find((p) => p.id === sel) ?? null;
  const wireColor = (w: Wire) => { const v = res.volt[w.a] ?? 0; return v > 0.05 ? `hsl(${Math.max(20, 45 - v * 4)}, 90%, 50%)` : '#64748b'; };
  const maxV = Math.max(1, ...parts.map((p) => p.x + W + 40)), maxY = Math.max(1, ...parts.map((p) => p.y + H + 40));

  return (
    <div data-testid="circuit-lab">
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>🔌 Circuit lab</h2>
      <p>Add parts, then tap one pin and another to join them with a wire. Real engineers test circuits like this before they buy parts.</p>
      <section className="card reallife"><h3>🌍 Why this matters</h3><p style={{ margin: 0 }}>Every phone charger, torch and mobile-money agent&apos;s phone is a circuit. Electricians and device repairers in Ghana read volts and milliamps all day. Ohm&apos;s law, volts ÷ ohms = amps, is how they work out the size of a part.</p></section>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
        {PALETTE.map((p) => <button key={p.kind} className="ghost small" title={p.help} onClick={() => add(p.kind)} data-testid={`add-${p.kind}`}>{p.emoji} {p.name}</button>)}
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
        <label>Start from <select defaultValue="" onChange={(e) => { if (e.target.value) load(e.target.value as 'led'); e.target.value = ''; }} data-testid="circuit-example"><option value="">an example…</option><option value="led">LED with a resistor</option><option value="divider">Voltage divider</option><option value="and">Two switches and an AND gate</option><option value="nightlight">Night light</option></select></label>
        <button className="ghost small" onClick={() => { setParts([]); setWires([]); setSel(null); setPending(null); }}>Clear</button>
        <button className="small" onClick={save} disabled={saving || parts.length === 0} data-testid="circuit-save">{saving ? 'Saving…' : '💾 Save to my projects'}</button>
      </div>
      {!res.hasBattery && parts.length > 0 && <p className="note">Add a battery to give the circuit power.</p>}
      {res.short && <p className="error" role="alert">⚠️ Short circuit! The battery has nothing but wire to push through. Add a resistor.</p>}
      {res.burnt.length > 0 && <p className="error" role="alert">💥 An LED is carrying too much current and would burn out. Add a resistor in the same loop (try 220 Ω).</p>}
      {!res.converged && <p className="note">This circuit is flipping back and forth. Check the loops around the transistor and gates.</p>}
      {msg && <p className="note" role="status">{msg}</p>}
      <svg ref={svg} viewBox={`0 0 ${Math.max(760, maxV)} ${Math.max(420, maxY)}`} style={{ width: '100%', background: '#f8fafc', border: '2px solid var(--line)', borderRadius: 12, touchAction: 'none' }} data-testid="circuit-canvas"
        onPointerMove={(e) => { if (!drag.current) return; const pt = point(e); patch(drag.current.id, { x: Math.max(0, Math.round((pt.x - drag.current.dx) / GRID) * GRID), y: Math.max(0, Math.round((pt.y - drag.current.dy) / GRID) * GRID) }); }}
        onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}>
        {Array.from({ length: 40 }, (_, i) => <line key={`gx${i}`} x1={i * 40} y1={0} x2={i * 40} y2={1200} stroke="#e2e8f0" strokeWidth={1} />)}
        {Array.from({ length: 30 }, (_, i) => <line key={`gy${i}`} x1={0} y1={i * 40} x2={1600} y2={i * 40} stroke="#e2e8f0" strokeWidth={1} />)}
        {wires.map((w) => { const a = pinXY(parts, w.a), b = pinXY(parts, w.b); if (!a || !b) return null; return <line key={w.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={wireColor(w)} strokeWidth={5} strokeLinecap="round" style={{ cursor: 'pointer' }} onClick={() => setWires(wires.filter((x) => x.id !== w.id))}><title>Tap to remove this wire</title></line>; })}
        {parts.map((p) => {
          const lit = res.lit[p.id] ?? 0; const on = p.kind === 'led' ? lit > 0 : p.kind === 'buzzer' ? res.sounding[p.id] : false;
          const I = res.current[p.id]; const dv = (a: string, b: string) => (res.volt[`${p.id}.${a}`] ?? 0) - (res.volt[`${p.id}.${b}`] ?? 0);
          const [ta, tb] = TERMINALS[p.kind];
          const note = p.kind === 'battery' ? `${p.value} V` : ['resistor', 'rheostat', 'ldr'].includes(p.kind) ? `${fmtV(Math.abs(dv(ta, tb)))} · ${fmtA(I)}` : p.kind === 'led' ? (res.burnt.includes(p.id) ? '💥' : fmtA(I)) : ['and', 'or', 'not'].includes(p.kind) ? `out ${res.gate[p.id] ?? 0}` : p.kind === 'npn' ? (I > 0.0005 ? 'ON' : 'off') : '';
          return (
            <g key={p.id} data-testid={`part-${p.kind}`}>
              <rect x={p.x} y={p.y} width={W} height={H} rx={8} fill={sel === p.id ? '#eef2ff' : '#fff'} stroke={sel === p.id ? '#4f46e5' : '#6366f1'} strokeWidth={2} style={{ cursor: 'grab' }}
                onPointerDown={(e) => { const pt = point(e); drag.current = { id: p.id, dx: pt.x - p.x, dy: pt.y - p.y }; setSel(p.id); }} />
              <text x={p.x + W / 2} y={p.y + 16} fontSize={11} textAnchor="middle" pointerEvents="none" fontWeight={700}>{PALETTE.find((x) => x.kind === p.kind)?.emoji} {nameOf(p.kind).split(' ')[0]}</text>
              <text x={p.x + W / 2} y={p.y + 32} fontSize={10} textAnchor="middle" pointerEvents="none" fill="#475569">{note}</text>
              {p.kind === 'led' && <circle cx={p.x + W / 2} cy={p.y - 10} r={9} fill={COLOR[p.color ?? 'red']} opacity={0.15 + 0.85 * lit} pointerEvents="none" style={{ filter: lit > 0.3 ? `drop-shadow(0 0 ${6 + 10 * lit}px ${COLOR[p.color ?? 'red']})` : undefined }} />}
              {p.kind === 'buzzer' && on && <text x={p.x + W / 2} y={p.y - 6} fontSize={18} textAnchor="middle" pointerEvents="none">🔊</text>}
              {(p.kind === 'button' || p.kind === 'switch') && <g style={{ cursor: 'pointer' }} data-testid={`toggle-${p.id}`}
                onPointerDown={(e) => { e.stopPropagation(); if (p.kind === 'button') patch(p.id, { on: true }); else patch(p.id, { on: !p.on }); }}
                onPointerUp={() => { if (p.kind === 'button') patch(p.id, { on: false }); }} onPointerLeave={() => { if (p.kind === 'button' && p.on) patch(p.id, { on: false }); }}>
                <circle cx={p.x + W / 2} cy={p.y - 10} r={11} fill={p.on ? '#22c55e' : '#cbd5e1'} stroke="#334155" strokeWidth={2} /><text x={p.x + W / 2} y={p.y - 6} fontSize={10} textAnchor="middle" pointerEvents="none">{p.on ? 'ON' : 'off'}</text>
              </g>}
              {TERMINALS[p.kind].map((t) => { const [dx, dy] = PIN[p.kind][t]; const pin = `${p.id}.${t}`; return (
                <g key={t} onPointerDown={(e) => { e.stopPropagation(); clickPin(pin); }} style={{ cursor: 'crosshair' }} data-testid={`pin-${pin}`}>
                  <circle cx={p.x + dx} cy={p.y + dy} r={9} fill="transparent" />
                  <circle cx={p.x + dx} cy={p.y + dy} r={5} fill={pending === pin ? '#f97316' : '#1e293b'} /><title>{`${nameOf(p.kind)} ${t}${res.hasBattery ? `: ${fmtV(res.volt[pin] ?? 0)}` : ''}`}</title>
                </g>); })}
            </g>
          );
        })}
      </svg>
      {pending && <p className="note">Now tap the pin you want to join it to.</p>}
      {selected && (
        <section className="card" data-testid="circuit-props">
          <h3>{PALETTE.find((x) => x.kind === selected.kind)?.emoji} {nameOf(selected.kind)}</h3>
          <p className="note">{PALETTE.find((x) => x.kind === selected.kind)?.help}</p>
          {selected.kind === 'battery' && <label>Volts <select value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })}>{[1.5, 3, 5, 9, 12].map((v) => <option key={v} value={v}>{v} V</option>)}</select></label>}
          {selected.kind === 'resistor' && <label>Ohms <select value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })} data-testid="res-value">{[100, 220, 330, 470, 1000, 2000, 4700, 10000, 100000].map((v) => <option key={v} value={v}>{fmtR(v)}</option>)}</select></label>}
          {selected.kind === 'rheostat' && <label>Turn the dimmer: {fmtR(selected.value)} <input type="range" min={10} max={10000} step={10} value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })} /></label>}
          {selected.kind === 'ldr' && <label>Light on the sensor: {selected.value}% <input type="range" min={0} max={100} value={selected.value} onChange={(e) => patch(selected.id, { value: Number(e.target.value) })} data-testid="ldr-light" /></label>}
          {selected.kind === 'led' && <label>Colour <select value={selected.color ?? 'red'} onChange={(e) => patch(selected.id, { color: e.target.value as LedColor })}>{(Object.keys(LED_VF) as LedColor[]).map((c) => <option key={c} value={c}>{c} (needs {LED_VF[c]} V)</option>)}</select></label>}
          {['resistor', 'rheostat', 'ldr'].includes(selected.kind) && res.hasBattery && (() => { const r = res.current[selected.id]; const v = Math.abs((res.volt[`${selected.id}.a`] ?? 0) - (res.volt[`${selected.id}.b`] ?? 0)); const ohm = v > 0.001 && Math.abs(r) > 1e-7 ? v / Math.abs(r) : null; return ohm ? <p>Ohm&apos;s law: {ohms(v, ohm).text}</p> : null; })()}
          <button className="ghost small" onClick={() => remove(selected.id)} data-testid="circuit-delete">Delete this part</button>
        </section>
      )}
      <section className="card" data-testid="circuit-challenges">
        <h3>🏆 Challenges ({done.length}/{CHALLENGES.length})</h3>
        <ul style={{ listStyle: 'none', padding: 0 }}>{CHALLENGES.map((c) => <li key={c.id} style={{ margin: '8px 0' }}>{done.includes(c.id) ? '✅' : '⬜'} <b>{c.title}</b><br /><small>{c.hint}</small></li>)}</ul>
      </section>
    </div>
  );
}
