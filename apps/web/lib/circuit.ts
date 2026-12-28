/**
 * Virtual circuit simulator: a small DC solver for the Circuit lab.
 *
 * Wires join terminals into nets. Every part is turned into a conductance (and sometimes a current source) between its
 * terminals and the whole circuit is solved by nodal analysis. Parts that switch (LEDs, transistors, logic gates) are
 * settled by repeating the solve until nothing changes. This is a teaching model, not SPICE: it is exact for resistor
 * networks and good enough to show LEDs, switches, light sensors, logic gates and a transistor switch behaving correctly.
 */
export type Kind = 'battery' | 'resistor' | 'rheostat' | 'ldr' | 'led' | 'button' | 'switch' | 'buzzer' | 'and' | 'or' | 'not' | 'npn' | 'capacitor' | 'clock' | 'seq';
export interface Part { id: string; kind: Kind; x: number; y: number; /** volts, ohms, or light % depending on kind */ value: number; /** switch closed or button held */ on?: boolean; color?: LedColor }
export interface Wire { id: string; a: string; b: string }
export type LedColor = 'red' | 'yellow' | 'green' | 'blue';

export const TERMINALS: Record<Kind, string[]> = {
  battery: ['+', '-'], resistor: ['a', 'b'], rheostat: ['a', 'b'], ldr: ['a', 'b'], led: ['a', 'k'], button: ['a', 'b'], switch: ['a', 'b'], buzzer: ['+', '-'],
  and: ['a', 'b', 'y'], or: ['a', 'b', 'y'], not: ['a', 'y'], npn: ['c', 'b', 'e'],
  capacitor: ['a', 'b'], clock: ['y'], seq: ['clk', 'q0', 'q1', 'q2'],
};
export const LED_VF: Record<LedColor, number> = { red: 1.9, yellow: 2.0, green: 2.1, blue: 3.0 };
export const DEFAULT_VALUE: Record<Kind, number> = { battery: 5, resistor: 220, rheostat: 1000, ldr: 50, led: 0, button: 0, switch: 0, buzzer: 0, and: 0, or: 0, not: 0, npn: 0, capacitor: 100, clock: 1, seq: 0 };

const BETA = 100;
const R_BATTERY = 0.5, R_LED_ON = 10, R_SWITCH = 0.01, R_BUZZER = 220, R_GATE_OUT = 50, R_BE = 50, R_CE_ON = 5, VBE = 0.7, HIGH = 5, THRESHOLD = 2.5;
const OPEN = 1e-9, MAX_ROUNDS = 60;
export const LED_SAFE_A = 0.03, BUZZ_A = 0.003;

/** Everything that remembers between time steps: capacitor charge, the sequencer's count, gate outputs and switch states. */
export interface SimState { t: number; cap: Record<string, number>; seq: Record<string, { n: number; prev: boolean }>; gate: Record<string, 0 | 1>; diode: Record<string, boolean>; npn: Record<string, 'off' | 'sat' | 'act'> }
export const newState = (): SimState => ({ t: 0, cap: {}, seq: {}, gate: {}, diode: {}, npn: {} });
const cloneState = (x: SimState): SimState => ({ t: x.t, cap: { ...x.cap }, seq: Object.fromEntries(Object.entries(x.seq).map(([k, v]) => [k, { ...v }])), gate: { ...x.gate }, diode: { ...x.diode }, npn: { ...x.npn } });

export interface Result {
  /** Seconds of circuit time so far (0 for a still picture). */
  time: number;
  /** Capacitor voltages and the sequencer's current step. */
  cap: Record<string, number>; step: Record<string, number>;
  /** Carry this into the next call to keep time moving. */
  state: SimState;
  /** Voltage at each terminal, keyed "partId.terminal". Zero when the circuit has no battery. */
  volt: Record<string, number>;
  /** Current through each part in amps (battery: delivered; LED: anode to cathode; transistor: collector to emitter). */
  current: Record<string, number>;
  /** LED brightness 0..1. */
  lit: Record<string, number>;
  sounding: Record<string, boolean>;
  /** Logic gate outputs. */
  gate: Record<string, 0 | 1>;
  /** LEDs carrying more current than a real one survives. */
  burnt: string[];
  /** A battery feeding almost nothing but wire. */
  short: boolean;
  converged: boolean;
  hasBattery: boolean;
}

/** Ohms for a part that behaves like a resistor right now. */
export function resistance(p: Part): number {
  if (p.kind === 'resistor' || p.kind === 'rheostat') return Math.max(1, p.value);
  if (p.kind === 'ldr') return 100_000 * Math.pow(0.01, Math.min(100, Math.max(0, p.value)) / 100); // 100 kΩ in the dark, 1 kΩ in bright light
  if (p.kind === 'buzzer') return R_BUZZER;
  if (p.kind === 'button' || p.kind === 'switch') return p.on ? R_SWITCH : 1 / OPEN;
  return Infinity;
}

function nets(parts: Part[], wires: Wire[]) {
  const parent = new Map<string, string>();
  const find = (k: string): string => { let r = k; while ((parent.get(r) ?? r) !== r) r = parent.get(r)!; parent.set(k, r); return r; };
  for (const p of parts) for (const t of TERMINALS[p.kind]) parent.set(`${p.id}.${t}`, `${p.id}.${t}`);
  for (const w of wires) if (parent.has(w.a) && parent.has(w.b)) parent.set(find(w.a), find(w.b));
  const index = new Map<string, number>(); const of = (pin: string) => { const r = find(pin); if (!index.has(r)) index.set(r, index.size); return index.get(r)!; };
  return { of, count: () => index.size };
}

function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let m = c; for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[m][c])) m = r;
    [a[c], a[m]] = [a[m], a[c]]; [b[c], b[m]] = [b[m], b[c]];
    const d = a[c][c] || 1e-12;
    for (let r = c + 1; r < n; r++) { const f = a[r][c] / d; if (!f) continue; for (let k = c; k < n; k++) a[r][k] -= f * a[c][k]; b[r] -= f * b[c]; }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= a[r][k] * x[k]; x[r] = s / (a[r][r] || 1e-12); }
  return x;
}

export interface SimOptions { /** Seconds to move forward. Leave out for a still picture (capacitors keep their charge, time stands still). */ dt?: number; state?: SimState }

export function simulate(parts: Part[], wires: Wire[], opts: SimOptions = {}): Result {
  const net = nets(parts, wires);
  const pin = (p: Part, t: string) => `${p.id}.${t}`;
  const battery = parts.find((p) => p.kind === 'battery');
  const st = cloneState(opts.state ?? newState());
  const dt = opts.dt; const moving = dt !== undefined && dt > 0;
  const empty: Result = { time: st.t, cap: {}, step: {}, state: st, volt: {}, current: {}, lit: {}, sounding: {}, gate: {}, burnt: [], short: false, converged: true, hasBattery: !!battery };
  for (const p of parts) for (const t of TERMINALS[p.kind]) net.of(pin(p, t));
  if (!battery) { for (const p of parts) for (const t of TERMINALS[p.kind]) empty.volt[pin(p, t)] = 0; return empty; }
  const ground = net.of(pin(battery, '-'));
  const n = net.count();
  const id = (pn: string) => net.of(pn);
  const level = (p: Part) => (Math.floor(st.t * Math.max(0.01, p.value) * 2) % 2 === 0 ? 1 : 0); // the clock starts high
  const seqOut = (p: Part, i: number) => ((st.seq[p.id]?.n ?? 0) % 3 === i ? 1 : 0);

  let v = new Array<number>(n).fill(0); let converged = false;
  for (let round = 0; round < MAX_ROUNDS && !converged; round++) {
    const G: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0)); const I = new Array<number>(n).fill(0);
    const stamp = (x: number, y: number, g: number) => { G[x][x] += g; G[y][y] += g; G[x][y] -= g; G[y][x] -= g; };
    const inject = (x: number, i: number) => { I[x] += i; };
    const drive = (node: number, high: number) => { const g = 1 / R_GATE_OUT; G[node][node] += g; I[node] += g * (high ? HIGH : 0); };
    for (const p of parts) {
      switch (p.kind) {
        case 'battery': { const g = 1 / R_BATTERY; stamp(id(pin(p, '+')), id(pin(p, '-')), g); inject(id(pin(p, '+')), g * p.value); inject(id(pin(p, '-')), -g * p.value); break; }
        case 'resistor': case 'rheostat': case 'ldr': case 'buzzer': case 'button': case 'switch': stamp(id(pin(p, TERMINALS[p.kind][0])), id(pin(p, TERMINALS[p.kind][1])), 1 / resistance(p)); break;
        case 'capacitor': {
          const a = id(pin(p, 'a')), b = id(pin(p, 'b'));
          if (moving) { const g = (p.value * 1e-6) / dt!; const vp = st.cap[p.id] ?? 0; stamp(a, b, g); inject(a, g * vp); inject(b, -g * vp); } else stamp(a, b, OPEN); // still picture: charge is held, no current
          break;
        }
        case 'led': {
          const a = id(pin(p, 'a')), k = id(pin(p, 'k')); const vf = LED_VF[p.color ?? 'red'];
          if (st.diode[p.id]) { const g = 1 / R_LED_ON; stamp(a, k, g); inject(a, g * vf); inject(k, -g * vf); } else stamp(a, k, OPEN);
          break;
        }
        case 'npn': {
          const c = id(pin(p, 'c')), b = id(pin(p, 'b')), e = id(pin(p, 'e')); const mode = st.npn[p.id] ?? 'off';
          if (mode === 'off') { stamp(b, e, OPEN); stamp(c, e, OPEN); break; }
          const gbe = 1 / R_BE; stamp(b, e, gbe); inject(b, gbe * VBE); inject(e, -gbe * VBE); // the base-emitter junction
          if (mode === 'sat') stamp(c, e, 1 / R_CE_ON);
          else { // active: the collector current is BETA times the base current, whatever the collector does
            const k = BETA * gbe; stamp(c, e, OPEN);
            G[c][b] += k; G[c][e] -= k; I[c] += k * VBE; G[e][b] -= k; G[e][e] += k; I[e] -= k * VBE;
          }
          break;
        }
        case 'and': case 'or': case 'not': drive(id(pin(p, 'y')), st.gate[p.id] ?? 0); break;
        case 'clock': drive(id(pin(p, 'y')), level(p)); break;
        case 'seq': for (let i = 0; i < 3; i++) drive(id(pin(p, `q${i}`)), seqOut(p, i)); break;
      }
    }
    for (let i = 0; i < n; i++) G[i][i] += OPEN; // keeps floating nets solvable
    const keep = [...Array(n).keys()].filter((i) => i !== ground); // the ground net is fixed at 0 V
    const x = solve(keep.map((r) => keep.map((c) => G[r][c])), keep.map((r) => I[r]));
    v = new Array<number>(n).fill(0); keep.forEach((k, i) => { v[k] = x[i]; });

    converged = true;
    for (const p of parts) {
      if (p.kind === 'led') {
        const vd = v[id(pin(p, 'a'))] - v[id(pin(p, 'k'))]; const on = st.diode[p.id] ?? false; const vf = LED_VF[p.color ?? 'red'];
        const next = on ? vd > vf - 0.05 : vd > vf + 0.05; if (next !== on) { st.diode[p.id] = next; converged = false; }
      } else if (p.kind === 'npn') {
        const vb = v[id(pin(p, 'b'))], ve = v[id(pin(p, 'e'))], vc = v[id(pin(p, 'c'))]; const vbe = vb - ve; const mode = st.npn[p.id] ?? 'off';
        let next = mode;
        if (mode === 'off') { if (vbe > VBE + 0.05) next = 'sat'; }
        else if (vbe < VBE - 0.05) next = 'off';
        else if (mode === 'sat') { const ib = (vbe - VBE) / R_BE; if ((vc - ve) / R_CE_ON > BETA * ib * 1.02) next = 'act'; }
        else if (vc - ve < 0.15) next = 'sat';
        if (next !== mode) { st.npn[p.id] = next; converged = false; }
      } else if (!moving && (p.kind === 'and' || p.kind === 'or' || p.kind === 'not')) {
        const hi = (t: string) => v[id(pin(p, t))] > THRESHOLD;
        const next: 0 | 1 = p.kind === 'and' ? (hi('a') && hi('b') ? 1 : 0) : p.kind === 'or' ? (hi('a') || hi('b') ? 1 : 0) : (hi('a') ? 0 : 1);
        if (next !== (st.gate[p.id] ?? 0)) { st.gate[p.id] = next; converged = false; } // a still picture settles the gates; moving time gives them a one-step delay instead
      }
    }
  }

  const res: Result = { ...empty, converged, hasBattery: true, volt: {}, current: {}, lit: {}, sounding: {}, gate: {}, burnt: [], short: false, cap: {}, step: {} };
  for (const p of parts) for (const t of TERMINALS[p.kind]) res.volt[pin(p, t)] = v[id(pin(p, t))] - v[ground];
  for (const p of parts) {
    const V = (t: string) => res.volt[pin(p, t)];
    switch (p.kind) {
      case 'battery': { const i = (p.value - (V('+') - V('-'))) / R_BATTERY; res.current[p.id] = i; if (i > 1) res.short = true; break; }
      case 'resistor': case 'rheostat': case 'ldr': case 'button': case 'switch': res.current[p.id] = (V('a') - V('b')) / resistance(p); break;
      case 'buzzer': { const i = (V('+') - V('-')) / R_BUZZER; res.current[p.id] = i; res.sounding[p.id] = i > BUZZ_A; break; }
      case 'capacitor': { const vc = V('a') - V('b'); res.current[p.id] = moving ? ((p.value * 1e-6) / dt!) * (vc - (st.cap[p.id] ?? 0)) : 0; res.cap[p.id] = moving ? vc : st.cap[p.id] ?? 0; if (moving) st.cap[p.id] = vc; break; }
      case 'led': {
        const i = st.diode[p.id] ? (V('a') - V('k') - LED_VF[p.color ?? 'red']) / R_LED_ON : 0; res.current[p.id] = Math.max(0, i);
        res.lit[p.id] = Math.min(1, Math.max(0, i - 0.0005) / 0.0195); /* under half a milliamp is too dim to see */ if (i > LED_SAFE_A) res.burnt.push(p.id); break;
      }
      case 'npn': { const mode = st.npn[p.id] ?? 'off'; const ib = mode === 'off' ? 0 : (V('b') - V('e') - VBE) / R_BE; res.current[p.id] = mode === 'off' ? 0 : mode === 'act' ? BETA * ib : (V('c') - V('e')) / R_CE_ON; break; }
      case 'and': case 'or': case 'not': {
        res.gate[p.id] = st.gate[p.id] ?? 0;
        if (moving) { const hi = (t: string) => V(t) > THRESHOLD; st.gate[p.id] = p.kind === 'and' ? (hi('a') && hi('b') ? 1 : 0) : p.kind === 'or' ? (hi('a') || hi('b') ? 1 : 0) : (hi('a') ? 0 : 1); }
        break;
      }
      case 'clock': res.gate[p.id] = level(p) as 0 | 1; break;
      case 'seq': {
        const cur = st.seq[p.id] ?? { n: 0, prev: false }; res.step[p.id] = cur.n % 3;
        if (moving) { const hi = V('clk') > THRESHOLD; st.seq[p.id] = { n: hi && !cur.prev ? cur.n + 1 : cur.n, prev: hi }; }
        break;
      }
    }
  }
  if (moving) st.t += dt!;
  res.time = empty.time; res.state = st;
  return res;
}

/** Runs the circuit forward for some seconds and reports what happened each step. Used by challenges and tests. */
export function run(parts: Part[], wires: Wire[], seconds: number, dt = 0.02, each?: (r: Result, t: number) => void, from?: SimState): Result {
  let state = from ?? newState(); let last = simulate(parts, wires, { dt, state });
  for (let t = 0; t < seconds; t += dt) { last = simulate(parts, wires, { dt, state }); state = last.state; each?.(last, t); }
  return last;
}

/** A short, kind sentence about what Ohm's law says for a resistor: used by the lab's helper text. */
export function ohms(voltage: number, ohmsValue: number): { amps: number; text: string } {
  const amps = voltage / ohmsValue;
  return { amps, text: `${voltage.toFixed(2)} V ÷ ${Math.round(ohmsValue)} Ω = ${(amps * 1000).toFixed(1)} mA` };
}

/** Parts a learner can add, with the order shown in the lab. */
export const PALETTE: { kind: Kind; name: string; emoji: string; help: string }[] = [
  { kind: 'battery', name: 'Battery', emoji: '🔋', help: 'Pushes current round the circuit. Its minus side is 0 V.' },
  { kind: 'resistor', name: 'Resistor', emoji: '〰️', help: 'Holds current back. Bigger ohms, less current.' },
  { kind: 'led', name: 'LED', emoji: '💡', help: 'Lights when current flows the right way. It needs a resistor or it burns out.' },
  { kind: 'button', name: 'Push button', emoji: '🔘', help: 'Joins two points only while you hold it.' },
  { kind: 'switch', name: 'Switch', emoji: '🎚️', help: 'Stays on or off.' },
  { kind: 'rheostat', name: 'Dimmer (variable resistor)', emoji: '🎛️', help: 'A resistor you can turn.' },
  { kind: 'ldr', name: 'Light sensor (LDR)', emoji: '🌞', help: 'Big resistance in the dark, small in bright light.' },
  { kind: 'buzzer', name: 'Buzzer', emoji: '🔔', help: 'Makes a sound when enough current flows.' },
  { kind: 'and', name: 'AND gate', emoji: '＆', help: 'Output is 1 only when both inputs are 1.' },
  { kind: 'or', name: 'OR gate', emoji: '∨', help: 'Output is 1 when either input is 1.' },
  { kind: 'not', name: 'NOT gate', emoji: '¬', help: 'Flips 1 to 0 and 0 to 1.' },
  { kind: 'npn', name: 'Transistor (NPN)', emoji: '🔺', help: 'A small current into its base lets about 100 times more flow from collector to emitter, until it is fully on.' },
  { kind: 'capacitor', name: 'Capacitor', emoji: '🪫', help: 'Stores charge. It fills up slowly through a resistor, which makes delays. Press Run to see time pass.' },
  { kind: 'clock', name: 'Clock (pulse)', emoji: '⏱️', help: 'Switches its output on and off by itself, a set number of times each second. Press Run.' },
  { kind: 'seq', name: 'Traffic sequencer', emoji: '🚦', help: 'Counts clock pulses and turns on outputs 0, 1, 2 one at a time, then starts again.' },
];

/** A few circuits to start from. Positions are on a 40-pixel grid. */
export type ExampleName = 'led' | 'divider' | 'and' | 'nightlight' | 'blink' | 'rc' | 'traffic';
export function example(name: ExampleName): { parts: Part[]; wires: Wire[] } {
  const P = (id: string, kind: Kind, x: number, y: number, extra: Partial<Part> = {}): Part => ({ id, kind, x, y, value: DEFAULT_VALUE[kind], ...extra });
  const W = (a: string, b: string): Wire => ({ id: `${a}~${b}`, a, b });
  // The battery's minus side is the 0 V reference for clocks and sequencers, so every circuit keeps a battery.
  if (name === 'blink') return { parts: [P('b1', 'battery', 40, 240), P('c1', 'clock', 200, 80, { value: 1 }), P('r1', 'resistor', 360, 80, { value: 330 }), P('d1', 'led', 520, 160, { color: 'red' })], wires: [W('c1.y', 'r1.a'), W('r1.b', 'd1.a'), W('d1.k', 'b1.-')] };
  if (name === 'rc') return { parts: [P('b1', 'battery', 40, 200, { value: 5 }), P('s1', 'switch', 200, 80, { on: false }), P('r1', 'resistor', 360, 80, { value: 10000 }), P('c1', 'capacitor', 520, 200, { value: 100 })], wires: [W('b1.+', 's1.a'), W('s1.b', 'r1.a'), W('r1.b', 'c1.a'), W('c1.b', 'b1.-')] };
  if (name === 'traffic') return { parts: [P('b1', 'battery', 40, 360), P('c1', 'clock', 40, 160, { value: 1 }), P('q1', 'seq', 200, 160), P('r1', 'resistor', 360, 40, { value: 330 }), P('r2', 'resistor', 360, 160, { value: 330 }), P('r3', 'resistor', 360, 280, { value: 330 }), P('dr', 'led', 520, 40, { color: 'red' }), P('dy', 'led', 520, 160, { color: 'yellow' }), P('dg', 'led', 520, 280, { color: 'green' })],
    wires: [W('c1.y', 'q1.clk'), W('q1.q0', 'r1.a'), W('q1.q1', 'r2.a'), W('q1.q2', 'r3.a'), W('r1.b', 'dr.a'), W('r2.b', 'dy.a'), W('r3.b', 'dg.a'), W('dr.k', 'b1.-'), W('dy.k', 'b1.-'), W('dg.k', 'b1.-')] };
  if (name === 'led') return { parts: [P('b1', 'battery', 80, 160, { value: 5 }), P('r1', 'resistor', 240, 80), P('d1', 'led', 400, 160, { color: 'red' })], wires: [W('b1.+', 'r1.a'), W('r1.b', 'd1.a'), W('d1.k', 'b1.-')] };
  if (name === 'divider') return { parts: [P('b1', 'battery', 80, 160, { value: 9 }), P('r1', 'resistor', 280, 80, { value: 1000 }), P('r2', 'resistor', 280, 240, { value: 2000 })], wires: [W('b1.+', 'r1.a'), W('r1.b', 'r2.a'), W('r2.b', 'b1.-')] };
  if (name === 'and') return { parts: [P('b1', 'battery', 40, 200), P('s1', 'switch', 200, 80), P('s2', 'switch', 200, 240), P('g1', 'and', 360, 160), P('r1', 'resistor', 520, 120), P('d1', 'led', 640, 200, { color: 'green' })],
    wires: [W('b1.+', 's1.a'), W('b1.+', 's2.a'), W('s1.b', 'g1.a'), W('s2.b', 'g1.b'), W('g1.y', 'r1.a'), W('r1.b', 'd1.a'), W('d1.k', 'b1.-')] };
  // Night light: the light sensor sits between the transistor's base and 0 V, so darkness (big resistance) turns the transistor on.
  return { parts: [P('b1', 'battery', 40, 240), P('r1', 'resistor', 200, 80, { value: 10000 }), P('l1', 'ldr', 200, 280, { value: 20 }), P('t1', 'npn', 360, 200), P('r2', 'resistor', 480, 80, { value: 220 }), P('d1', 'led', 600, 160, { color: 'yellow' })],
    wires: [W('b1.+', 'r1.a'), W('r1.b', 't1.b'), W('r1.b', 'l1.a'), W('l1.b', 'b1.-'), W('t1.e', 'b1.-'), W('b1.+', 'r2.a'), W('r2.b', 'd1.a'), W('d1.k', 't1.c')] };
}
