import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../lib/circuit.ts';

const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} ± ${tol}, got ${a}`);

test('a battery, a 220 ohm resistor and a red LED light up with about 13 mA', () => {
  const { parts, wires } = C.example('led'); const r = C.simulate(parts, wires);
  assert.equal(r.converged, true);
  near(r.current['d1'] * 1000, (5 - 1.9) / (220 + 10 + 0.5) * 1000, 0.3, 'LED current mA');
  assert.ok(r.lit['d1'] > 0.3); assert.equal(r.burnt.length, 0); assert.equal(r.short, false);
});

test('Ohm\'s law and a voltage divider: 9 V across 1k and 2k gives 6 V on the lower resistor', () => {
  const { parts, wires } = C.example('divider'); const r = C.simulate(parts, wires);
  near(r.volt['r2.a'] - r.volt['r2.b'], 6, 0.1, 'lower resistor volts'); near(r.current['r1'] * 1000, 3, 0.1, 'mA');
});

test('an LED with no resistor burns out, and one wired backwards stays dark', () => {
  const { parts, wires } = C.example('led');
  const noResistor = C.simulate(parts, [{ id: 'a', a: 'b1.+', b: 'd1.a' }, { id: 'b', a: 'd1.k', b: 'b1.-' }]);
  assert.deepEqual(noResistor.burnt, ['d1']);
  const backwards = C.simulate(parts, [{ id: 'a', a: 'b1.+', b: 'r1.a' }, { id: 'b', a: 'r1.b', b: 'd1.k' }, { id: 'c', a: 'd1.a', b: 'b1.-' }]);
  assert.equal(backwards.lit['d1'], 0);
});

test('a blue LED does not light from a 3 V battery but a red one does', () => {
  const base = C.example('led'); base.parts[0].value = 3;
  const blue = C.simulate(base.parts.map((p) => (p.id === 'd1' ? { ...p, color: 'blue' as const } : p)), base.wires);
  assert.equal(blue.lit['d1'], 0);
  assert.ok(C.simulate(base.parts, base.wires).lit['d1'] > 0);
});

test('a push button only lets current through while it is held', () => {
  const parts: C.Part[] = [{ id: 'b1', kind: 'battery', x: 0, y: 0, value: 5 }, { id: 'k1', kind: 'button', x: 0, y: 0, value: 0, on: false }, { id: 'r1', kind: 'resistor', x: 0, y: 0, value: 330 }, { id: 'd1', kind: 'led', x: 0, y: 0, value: 0, color: 'red' }];
  const wires: C.Wire[] = [{ id: '1', a: 'b1.+', b: 'k1.a' }, { id: '2', a: 'k1.b', b: 'r1.a' }, { id: '3', a: 'r1.b', b: 'd1.a' }, { id: '4', a: 'd1.k', b: 'b1.-' }];
  assert.equal(C.simulate(parts, wires).lit['d1'], 0);
  assert.ok(C.simulate(parts.map((p) => (p.id === 'k1' ? { ...p, on: true } : p)), wires).lit['d1'] > 0.3);
});

test('an AND gate lights the LED only when both switches are on; OR when either; NOT flips', () => {
  const run = (a: boolean, b: boolean) => { const e = C.example('and'); return C.simulate(e.parts.map((p) => (p.id === 's1' ? { ...p, on: a } : p.id === 's2' ? { ...p, on: b } : p)), e.wires); };
  assert.equal(run(true, true).gate['g1'], 1); assert.ok(run(true, true).lit['d1'] > 0.3);
  for (const [a, b] of [[false, false], [true, false], [false, true]] as const) { assert.equal(run(a, b).gate['g1'], 0); assert.equal(run(a, b).lit['d1'], 0); }
  const or = (a: boolean, b: boolean) => { const e = C.example('and'); return C.simulate(e.parts.map((p) => (p.id === 'g1' ? { ...p, kind: 'or' as const } : p.id === 's1' ? { ...p, on: a } : p.id === 's2' ? { ...p, on: b } : p)), e.wires).gate['g1']; };
  assert.deepEqual([or(false, false), or(true, false), or(false, true), or(true, true)], [0, 1, 1, 1]);
  const not: C.Part[] = [{ id: 'b1', kind: 'battery', x: 0, y: 0, value: 5 }, { id: 's1', kind: 'switch', x: 0, y: 0, value: 0, on: false }, { id: 'n1', kind: 'not', x: 0, y: 0, value: 0 }];
  const nw: C.Wire[] = [{ id: '1', a: 'b1.+', b: 's1.a' }, { id: '2', a: 's1.b', b: 'n1.a' }];
  assert.equal(C.simulate(not, nw).gate['n1'], 1);
  assert.equal(C.simulate(not.map((p) => (p.id === 's1' ? { ...p, on: true } : p)), nw).gate['n1'], 0);
});

test('night light: the LED is on in the dark and off in bright light', () => {
  const at = (light: number) => { const e = C.example('nightlight'); return C.simulate(e.parts.map((p) => (p.kind === 'ldr' ? { ...p, value: light } : p)), e.wires); };
  assert.ok(at(0).lit['d1'] > 0.3, 'dark'); assert.equal(at(100).lit['d1'], 0, 'bright');
  assert.ok(C.resistance({ id: 'x', kind: 'ldr', x: 0, y: 0, value: 0 }) > C.resistance({ id: 'x', kind: 'ldr', x: 0, y: 0, value: 100 }) * 50);
});

test('a short circuit is reported, an empty or battery-less circuit is calm, and a buzzer sounds with enough current', () => {
  const short = C.simulate([{ id: 'b1', kind: 'battery', x: 0, y: 0, value: 5 }], [{ id: 'w', a: 'b1.+', b: 'b1.-' }]);
  assert.equal(short.short, true);
  const none = C.simulate([{ id: 'r1', kind: 'resistor', x: 0, y: 0, value: 100 }], []); assert.equal(none.hasBattery, false); assert.equal(none.volt['r1.a'], 0);
  const buzz = C.simulate([{ id: 'b1', kind: 'battery', x: 0, y: 0, value: 5 }, { id: 'z1', kind: 'buzzer', x: 0, y: 0, value: 0 }], [{ id: '1', a: 'b1.+', b: 'z1.+' }, { id: '2', a: 'z1.-', b: 'b1.-' }]);
  assert.equal(buzz.sounding['z1'], true);
});

test('Ohm helper text', () => { assert.equal(C.ohms(5, 250).text, '5.00 V ÷ 250 Ω = 20.0 mA'); });
