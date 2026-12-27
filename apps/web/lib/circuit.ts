/**
 * Virtual circuit simulator: a small DC solver for the Circuit lab.
 *
 * Wires join terminals into nets. Every part is turned into a conductance (and sometimes a current source) between its
 * terminals and the whole circuit is solved by nodal analysis. Parts that switch (LEDs, transistors, logic gates) are
 * settled by repeating the solve until nothing changes. This is a teaching model, not SPICE: it is exact for resistor
 * networks and good enough to show LEDs, switches, light sensors, logic gates and a transistor switch behaving correctly.
 */
export type Kind = 'battery' | 'resistor' | 'rheostat' | 'ldr' | 'led' | 'button' | 'switch' | 'buzzer' | 'and' | 'or' | 'not' | 'npn';
export interface Part { id: string; kind: Kind; x: number; y: number; /** volts, ohms, or light % depending on kind */ value: number; /** switch closed or button held */ on?: boolean; color?: LedColor }
export interface Wire { id: string; a: string; b: string }
export type LedColor = 'red' | 'yellow' | 'green' | 'blue';

export const TERMINALS: Record<Kind, string[]> = {
  battery: ['+', '-'], resistor: ['a', 'b'], rheostat: ['a', 'b'], ldr: ['a', 'b'], led: ['a', 'k'], button: ['a', 'b'], switch: ['a', 'b'], buzzer: ['+', '-'],
  and: ['a', 'b', 'y'], or: ['a', 'b', 'y'], not: ['a', 'y'], npn: ['c', 'b', 'e'],
};
export const LED_VF: Record<LedColor, number> = { red: 1.9, yellow: 2.0, green: 2.1, blue: 3.0 };
export const DEFAULT_VALUE: Record<Kind, number> = { battery: 5, resistor: 220, rheostat: 1000, ldr: 50, led: 0, button: 0, switch: 0, buzzer: 0, and: 0, or: 0, not: 0, npn: 0 };

const R_BATTERY = 0.5, R_LED_ON = 10, R_SWITCH = 0.01, R_BUZZER = 220, R_GATE_OUT = 50, R_BE = 50, R_CE_ON = 5, VBE = 0.7, HIGH = 5, THRESHOLD = 2.5;
const OPEN = 1e-9, MAX_ROUNDS = 60;
export const LED_SAFE_A = 0.03, BUZZ_A = 0.003;

export interface Result {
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

export function simulate(parts: Part[], wires: Wire[]): Result {
  const net = nets(parts, wires);
  const pin = (p: Part, t: string) => `${p.id}.${t}`;
  const battery = parts.find((p) => p.kind === 'battery');
  const empty: Result = { volt: {}, current: {}, lit: {}, sounding: {}, gate: {}, burnt: [], short: false, converged: true, hasBattery: !!battery };
  for (const p of parts) for (const t of TERMINALS[p.kind]) net.of(pin(p, t));
  if (!battery) { for (const p of parts) for (const t of TERMINALS[p.kind]) empty.volt[pin(p, t)] = 0; return empty; }
  const ground = net.of(pin(battery, '-'));
  const n = net.count();
  const id = (pn: string) => net.of(pn);

  // State that changes between rounds: LED/transistor-diode on/off and gate outputs.
  const diodeOn = new Map<string, boolean>(); const gateOut = new Map<string, 0 | 1>();
  let v = new Array<number>(n).fill(0); let converged = false;

  for (let round = 0; round < MAX_ROUNDS && !converged; round++) {
    const G: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0)); const I = new Array<number>(n).fill(0);
    const stamp = (x: number, y: number, g: number) => { G[x][x] += g; G[y][y] += g; G[x][y] -= g; G[y][x] -= g; };
    const inject = (x: number, i: number) => { I[x] += i; };
    for (const p of parts) {
      switch (p.kind) {
        case 'battery': { const g = 1 / R_BATTERY; stamp(id(pin(p, '+')), id(pin(p, '-')), g); inject(id(pin(p, '+')), g * p.value); inject(id(pin(p, '-')), -g * p.value); break; }
        case 'resistor': case 'rheostat': case 'ldr': case 'buzzer': case 'button': case 'switch': stamp(id(pin(p, TERMINALS[p.kind][0])), id(pin(p, TERMINALS[p.kind][1])), 1 / resistance(p)); break;
        case 'led': {
          const a = id(pin(p, 'a')), k = id(pin(p, 'k')); const vf = LED_VF[p.color ?? 'red'];
          if (diodeOn.get(p.id)) { const g = 1 / R_LED_ON; stamp(a, k, g); inject(a, g * vf); inject(k, -g * vf); } else stamp(a, k, OPEN);
          break;
        }
        case 'npn': {
          const c = id(pin(p, 'c')), b = id(pin(p, 'b')), e = id(pin(p, 'e'));
          if (diodeOn.get(p.id)) { const g = 1 / R_BE; stamp(b, e, g); inject(b, g * VBE); inject(e, -g * VBE); stamp(c, e, 1 / R_CE_ON); } else { stamp(b, e, OPEN); stamp(c, e, OPEN); }
          break;
        }
        case 'and': case 'or': case 'not': {
          const y = id(pin(p, 'y')); const g = 1 / R_GATE_OUT; const out = gateOut.get(p.id) ?? 0;
          G[y][y] += g; I[y] += g * (out ? HIGH : 0);
          break;
        }
      }
    }
    for (let i = 0; i < n; i++) G[i][i] += OPEN; // keeps floating nets solvable
    // Ground net is fixed at 0 V: drop its row and column.
    const keep = [...Array(n).keys()].filter((i) => i !== ground);
    const x = solve(keep.map((r) => keep.map((c) => G[r][c])), keep.map((r) => I[r]));
    v = new Array<number>(n).fill(0); keep.forEach((k, i) => { v[k] = x[i]; });

    converged = true;
    for (const p of parts) {
      if (p.kind === 'led') {
        const vd = v[id(pin(p, 'a'))] - v[id(pin(p, 'k'))]; const on = diodeOn.get(p.id) ?? false; const vf = LED_VF[p.color ?? 'red'];
        const next = on ? vd > vf - 0.05 : vd > vf + 0.05; if (next !== on) { diodeOn.set(p.id, next); converged = false; }
      } else if (p.kind === 'npn') {
        const vbe = v[id(pin(p, 'b'))] - v[id(pin(p, 'e'))]; const on = diodeOn.get(p.id) ?? false;
        const next = on ? vbe > VBE - 0.05 : vbe > VBE + 0.05; if (next !== on) { diodeOn.set(p.id, next); converged = false; }
      } else if (p.kind === 'and' || p.kind === 'or' || p.kind === 'not') {
        const hi = (t: string) => v[id(pin(p, t))] > THRESHOLD;
        const next: 0 | 1 = p.kind === 'and' ? (hi('a') && hi('b') ? 1 : 0) : p.kind === 'or' ? (hi('a') || hi('b') ? 1 : 0) : (hi('a') ? 0 : 1);
        if (next !== (gateOut.get(p.id) ?? 0)) { gateOut.set(p.id, next); converged = false; }
      }
    }
  }

  const res: Result = { ...empty, converged, hasBattery: true, volt: {}, current: {}, lit: {}, sounding: {}, gate: {}, burnt: [], short: false };
  for (const p of parts) for (const t of TERMINALS[p.kind]) res.volt[pin(p, t)] = v[id(pin(p, t))] - v[ground];
  for (const p of parts) {
    const V = (t: string) => res.volt[pin(p, t)];
    switch (p.kind) {
      case 'battery': { const i = (p.value - (V('+') - V('-'))) / R_BATTERY; res.current[p.id] = i; if (i > 1) res.short = true; break; }
      case 'resistor': case 'rheostat': case 'ldr': case 'button': case 'switch': res.current[p.id] = (V('a') - V('b')) / resistance(p); break;
      case 'buzzer': { const i = (V('+') - V('-')) / R_BUZZER; res.current[p.id] = i; res.sounding[p.id] = i > BUZZ_A; break; }
      case 'led': {
        const i = diodeOn.get(p.id) ? (V('a') - V('k') - LED_VF[p.color ?? 'red']) / R_LED_ON : 0; res.current[p.id] = Math.max(0, i);
        res.lit[p.id] = Math.min(1, Math.max(0, i - 0.0005) / 0.0195); /* under half a milliamp is too dim to see */ if (i > LED_SAFE_A) res.burnt.push(p.id); break;
      }
      case 'npn': res.current[p.id] = diodeOn.get(p.id) ? (V('c') - V('e')) / R_CE_ON : 0; break;
      case 'and': case 'or': case 'not': res.gate[p.id] = gateOut.get(p.id) ?? 0; break;
    }
  }
  return res;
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
  { kind: 'npn', name: 'Transistor (NPN)', emoji: '🔺', help: 'A switch you turn on with a small current into its base.' },
];

/** A few circuits to start from. Positions are on a 40-pixel grid. */
export function example(name: 'led' | 'divider' | 'and' | 'nightlight'): { parts: Part[]; wires: Wire[] } {
  const P = (id: string, kind: Kind, x: number, y: number, extra: Partial<Part> = {}): Part => ({ id, kind, x, y, value: DEFAULT_VALUE[kind], ...extra });
  const W = (a: string, b: string): Wire => ({ id: `${a}~${b}`, a, b });
  if (name === 'led') return { parts: [P('b1', 'battery', 80, 160, { value: 5 }), P('r1', 'resistor', 240, 80), P('d1', 'led', 400, 160, { color: 'red' })], wires: [W('b1.+', 'r1.a'), W('r1.b', 'd1.a'), W('d1.k', 'b1.-')] };
  if (name === 'divider') return { parts: [P('b1', 'battery', 80, 160, { value: 9 }), P('r1', 'resistor', 280, 80, { value: 1000 }), P('r2', 'resistor', 280, 240, { value: 2000 })], wires: [W('b1.+', 'r1.a'), W('r1.b', 'r2.a'), W('r2.b', 'b1.-')] };
  if (name === 'and') return { parts: [P('b1', 'battery', 40, 200), P('s1', 'switch', 200, 80), P('s2', 'switch', 200, 240), P('g1', 'and', 360, 160), P('r1', 'resistor', 520, 120), P('d1', 'led', 640, 200, { color: 'green' })],
    wires: [W('b1.+', 's1.a'), W('b1.+', 's2.a'), W('s1.b', 'g1.a'), W('s2.b', 'g1.b'), W('g1.y', 'r1.a'), W('r1.b', 'd1.a'), W('d1.k', 'b1.-')] };
  // Night light: the light sensor sits between the transistor's base and 0 V, so darkness (big resistance) turns the transistor on.
  return { parts: [P('b1', 'battery', 40, 240), P('r1', 'resistor', 200, 80, { value: 10000 }), P('l1', 'ldr', 200, 280, { value: 20 }), P('t1', 'npn', 360, 200), P('r2', 'resistor', 480, 80, { value: 220 }), P('d1', 'led', 600, 160, { color: 'yellow' })],
    wires: [W('b1.+', 'r1.a'), W('r1.b', 't1.b'), W('r1.b', 'l1.a'), W('l1.b', 'b1.-'), W('t1.e', 'b1.-'), W('b1.+', 'r2.a'), W('r2.b', 'd1.a'), W('d1.k', 't1.c')] };
}
