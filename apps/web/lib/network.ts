/** Network Lab: draw cables between devices and send a packet. Pure and deterministic. */
export interface Device { id: string; name: string; emoji: string; x: number; y: number }
export type Cable = [string, string];

const key = (a: string, b: string) => [a, b].sort().join('|');
export const sameCable = (c: Cable, a: string, b: string) => key(c[0], c[1]) === key(a, b);

/** Shortest path (fewest hops) from one device to another, ignoring any cables in `broken`. Null when there is no way through. */
export function route(cables: Cable[], from: string, to: string, broken: Cable[] = []): string[] | null {
  const bad = new Set(broken.map((c) => key(c[0], c[1])));
  const adj = new Map<string, string[]>();
  for (const [a, b] of cables) {
    if (a === b || bad.has(key(a, b))) continue;
    adj.set(a, [...(adj.get(a) ?? []), b]); adj.set(b, [...(adj.get(b) ?? []), a]);
  }
  const prev = new Map<string, string | null>([[from, null]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift()!;
    if (cur === to) { const out: string[] = []; for (let n: string | null = to; n; n = prev.get(n) ?? null) out.unshift(n); return out; }
    for (const n of (adj.get(cur) ?? []).sort()) if (!prev.has(n)) { prev.set(n, cur); q.push(n); }
  }
  return null;
}

/** True when the packet still arrives however any ONE cable breaks. */
export const survivesAnyBreak = (cables: Cable[], from: string, to: string) =>
  route(cables, from, to) !== null && cables.every((c) => route(cables, from, to, [c]) !== null);

export interface Challenge {
  id: number; name: string; hint: string; why: string; from: string; to: string; maxCables: number;
  devices: Device[];
  check: (cables: Cable[]) => { ok: boolean; message: string };
}

const D = (id: string, name: string, emoji: string, x: number, y: number): Device => ({ id, name, emoji, x, y });

export const CHALLENGES: Challenge[] = [
  {
    id: 1, name: 'Say hello', hint: 'Connect the phone to the school server. Tap a device, then tap another to lay a cable.',
    why: 'Every message you send travels through devices called routers that pass it along, like people passing a note across a classroom.',
    from: 'phone', to: 'server', maxCables: 4,
    devices: [D('phone', 'Phone', '📱', 60, 150), D('router', 'Router', '📡', 180, 80), D('server', 'School server', '🖥️', 300, 150)],
    check: (c) => route(c, 'phone', 'server') ? { ok: true, message: 'The packet got through!' } : { ok: false, message: 'No way through yet. The packet needs cables all the way to the server.' },
  },
  {
    id: 2, name: 'Backup road', hint: 'Make a network that still works if ANY one cable breaks. Use two different roads from the phone to the server.',
    why: 'Real networks, like the one that keeps this app online, have backup routes so one broken cable or machine does not stop everyone.',
    from: 'phone', to: 'server', maxCables: 5,
    devices: [D('phone', 'Phone', '📱', 40, 150), D('r1', 'Router A', '📡', 170, 60), D('r2', 'Router B', '📡', 170, 240), D('server', 'School server', '🖥️', 310, 150)],
    check: (c) => {
      if (!route(c, 'phone', 'server')) return { ok: false, message: 'The packet cannot get through yet.' };
      if (!survivesAnyBreak(c, 'phone', 'server')) return { ok: false, message: 'It works, but one cable is a single point of failure. If it broke, the phone would be cut off. Add a second road.' };
      return { ok: true, message: 'Brilliant! Whichever cable breaks, the packet finds another way.' };
    },
  },
  {
    id: 3, name: 'Fewest cables', hint: 'Connect all four computers so each can reach the server, using as few cables as possible.',
    why: 'Cables cost money and time to install. Network engineers plan the smallest network that still connects everyone.',
    from: 'a', to: 'server', maxCables: 6,
    devices: [D('a', 'Class A', '💻', 50, 50), D('b', 'Class B', '💻', 50, 250), D('c', 'Class C', '💻', 330, 50), D('server', 'School server', '🖥️', 190, 150)],
    check: (c) => {
      const all = ['a', 'b', 'c'].every((d) => route(c, d, 'server'));
      if (!all) return { ok: false, message: 'Some computers still cannot reach the server.' };
      if (c.length > 3) return { ok: false, message: `Everyone connects, but you used ${c.length} cables. 3 is enough. Which one is not needed?` };
      return { ok: true, message: 'Everyone is connected with just 3 cables!' };
    },
  },
];
