/** Robotics Lab simulator. Pure and deterministic, so it is easy to test. Learners build programs from blocks; nothing they write is ever executed as code. */
export type Dir = 0 | 1 | 2 | 3; // north, east, south, west
export type Cmd = { cmd: 'forward' | 'left' | 'right' } | { cmd: 'repeat'; times: number; body: ('forward' | 'left' | 'right')[] };

export interface Level {
  id: number; name: string; hint: string; width: number; height: number;
  /** One string per row: # wall, S start, G goal, * star, . floor. */
  map: string[];
  startDir: Dir;
  /** Most blocks allowed (a repeat counts as 1 plus its inside blocks). */
  maxBlocks: number;
  needAllStars?: boolean;
}

export const LEVELS: Level[] = [
  { id: 1, name: 'First steps', hint: 'Use Forward to reach the flag.', width: 5, height: 3, startDir: 1, maxBlocks: 6, map: ['.....', 'S..G.', '.....'] },
  { id: 2, name: 'Turn the corner', hint: 'The robot must turn. Left and Right turn on the spot.', width: 4, height: 4, startDir: 1, maxBlocks: 8, map: ['S...', '....', '...G', '....'] },
  { id: 3, name: 'Around the wall', hint: 'Walls block the way. Go around them.', width: 5, height: 5, startDir: 1, maxBlocks: 12, map: ['S....', '.###.', '.#G#.', '.#.#.', '.....'] },
  { id: 4, name: 'Collect the stars', hint: 'Pick up every star ⭐ on the way to the flag.', width: 5, height: 4, startDir: 1, maxBlocks: 14, needAllStars: true, map: ['S.*..', '.....', '.*...', '....G'] },
  { id: 5, name: 'The long road', hint: 'Too many blocks! A Repeat block runs the same moves again and again.', width: 9, height: 3, startDir: 1, maxBlocks: 3, map: ['.........', 'S.......G', '.........'] },
];

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

export function countBlocks(p: Cmd[]): number {
  return p.reduce((n, c) => n + (c.cmd === 'repeat' ? 1 + c.body.length : 1), 0);
}

export interface Frame { x: number; y: number; dir: Dir; stars: number }
export interface Result { frames: Frame[]; outcome: 'goal' | 'crashed' | 'short' | 'too-long' | 'missed-stars'; starsTotal: number }

function find(level: Level, ch: string): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  level.map.forEach((row, y) => [...row].forEach((c, x) => { if (c === ch) out.push({ x, y }); }));
  return out;
}

export function simulate(level: Level, program: Cmd[]): Result {
  const starsAt = new Set(find(level, '*').map((p) => `${p.x},${p.y}`));
  const starsTotal = starsAt.size;
  const goal = find(level, 'G')[0];
  const start = find(level, 'S')[0];
  const flat: ('forward' | 'left' | 'right')[] = [];
  for (const c of program) {
    if (c.cmd === 'repeat') for (let i = 0; i < Math.min(Math.max(c.times, 1), 20); i++) flat.push(...c.body);
    else flat.push(c.cmd);
  }
  let { x, y } = start; let dir = level.startDir; let stars = 0;
  const frames: Frame[] = [{ x, y, dir, stars }];
  if (countBlocks(program) > level.maxBlocks || flat.length > 300) return { frames, outcome: 'too-long', starsTotal };
  for (const c of flat) {
    if (c === 'left') dir = ((dir + 3) % 4) as Dir;
    else if (c === 'right') dir = ((dir + 1) % 4) as Dir;
    else {
      const nx = x + DX[dir], ny = y + DY[dir];
      const wall = nx < 0 || ny < 0 || nx >= level.width || ny >= level.height || level.map[ny][nx] === '#';
      if (wall) { frames.push({ x, y, dir, stars }); return { frames, outcome: 'crashed', starsTotal }; }
      x = nx; y = ny;
      if (starsAt.delete(`${x},${y}`)) stars++;
    }
    frames.push({ x, y, dir, stars });
  }
  if (x !== goal.x || y !== goal.y) return { frames, outcome: 'short', starsTotal };
  if (level.needAllStars && stars < starsTotal) return { frames, outcome: 'missed-stars', starsTotal };
  return { frames, outcome: 'goal', starsTotal };
}
