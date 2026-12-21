'use client';
import { useEffect, useRef, useState } from 'react';
import { LEVELS, countBlocks, simulate, type Cmd, type Frame, type Level } from '../lib/robot';

type Move = 'forward' | 'left' | 'right';
const KEY = 'desloop.robot.done';
const ARROW = ['⬆️', '➡️', '⬇️', '⬅️'];

function doneLevels(): number[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as number[]; } catch { return []; }
}
const label = (c: Move) => (c === 'forward' ? '⬆ Forward' : c === 'left' ? '↶ Left' : '↷ Right');

/** Program a robot with blocks. Nothing typed here is run as code, so it is safe for any age. */
export function RoboticsLab({ onExit }: { onExit: () => void }) {
  const [done, setDone] = useState<number[]>(() => doneLevels());
  const [level, setLevel] = useState<Level | null>(null);
  if (!level) {
    return (
      <>
        <button className="ghost small" onClick={onExit}>← Back to lessons</button>
        <h2>🤖 Robotics lab</h2>
        <p>Give the robot a list of moves to reach the flag. This is how real robots, drones and factory machines are programmed: one step after another.</p>
        <section className="card reallife">
          <h3>🌍 Why this matters</h3>
          <p style={{ margin: 0 }}>Robots on farms, in hospitals and in factories follow exact steps, and engineers fix mistakes by testing, one step at a time. A Repeat block is a loop, one of the biggest ideas in all of programming.</p>
        </section>
        <ul className="grid two">
          {LEVELS.map((l) => (
            <li key={l.id} className="card" style={{ marginTop: 0 }}>
              <h3 style={{ margin: 0 }}>{done.includes(l.id) ? '✅' : '🔹'} Level {l.id}: {l.name}</h3>
              <p style={{ margin: '6px 0 10px' }}>{l.hint}</p>
              <button onClick={() => setLevel(l)} data-testid={`robot-level-${l.id}`}>{done.includes(l.id) ? 'Play again' : 'Play'}</button>
            </li>
          ))}
        </ul>
      </>
    );
  }
  return <LevelView key={level.id} level={level} onBack={() => { setDone(doneLevels()); setLevel(null); }} onNext={() => { setDone(doneLevels()); setLevel(LEVELS.find((l) => l.id === level.id + 1) ?? null); }} />;
}

function LevelView({ level, onBack, onNext }: { level: Level; onBack: () => void; onNext: () => void }) {
  const [program, setProgram] = useState<Cmd[]>([]);
  const [open, setOpen] = useState<{ times: number } | null>(null); // a Repeat block being filled
  const [frame, setFrame] = useState<Frame>(() => simulate(level, []).frames[0]);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [won, setWon] = useState(false);
  const [collected, setCollected] = useState<Set<string>>(new Set());
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const blocks = countBlocks(program);
  const full = blocks >= level.maxBlocks;

  function add(m: Move) {
    if (running || full) return;
    setMsg(null);
    if (open) setProgram((p) => { const last = p[p.length - 1] as Extract<Cmd, { cmd: 'repeat' }>; return [...p.slice(0, -1), { ...last, body: [...last.body, m] }]; });
    else setProgram((p) => [...p, { cmd: m }]);
  }
  function startRepeat(times: number) {
    if (running || open || blocks + 1 > level.maxBlocks) return;
    setProgram((p) => [...p, { cmd: 'repeat', times, body: [] }]);
    setOpen({ times });
  }
  function undo() {
    if (running) return;
    setMsg(null);
    setProgram((p) => {
      const last = p[p.length - 1];
      if (!last) return p;
      if (last.cmd === 'repeat' && last.body.length > 0) return [...p.slice(0, -1), { ...last, body: last.body.slice(0, -1) }];
      if (last.cmd === 'repeat') setOpen(null);
      return p.slice(0, -1);
    });
  }
  function clear() { if (!running) { setCollected(new Set()); setProgram([]); setOpen(null); setMsg(null); setFrame(simulate(level, []).frames[0]); } }

  function run() {
    if (running) return;
    const clean = program.filter((c) => c.cmd !== 'repeat' || c.body.length > 0);
    setOpen(null);
    const r = simulate(level, clean);
    setMsg(null); setRunning(true); setCollected(new Set());
    let i = 0;
    setFrame(r.frames[0]);
    timer.current = setInterval(() => {
      i++;
      if (i >= r.frames.length) {
        if (timer.current) clearInterval(timer.current);
        setRunning(false);
        const text = {
          goal: '🎉 You did it! The robot reached the flag.',
          crashed: '💥 Oops! The robot bumped into a wall. Check your moves and try again.',
          short: 'The robot stopped before the flag. Add more moves.',
          'too-long': `That is too many blocks. You can use ${level.maxBlocks}. Try a Repeat block!`,
          'missed-stars': `You reached the flag but missed some stars (${r.frames[r.frames.length - 1].stars} of ${r.starsTotal}). Collect them all!`,
        }[r.outcome];
        setMsg({ kind: r.outcome === 'goal' ? 'ok' : 'error', text });
        if (r.outcome === 'goal') {
          setWon(true);
          try { localStorage.setItem(KEY, JSON.stringify([...new Set([...doneLevels(), level.id])])); } catch { /* storage unavailable */ }
        }
        return;
      }
      setFrame(r.frames[i]);
      setCollected((c) => new Set(c).add(`${r.frames[i].x},${r.frames[i].y}`));
    }, 350);
  }

  const cells = [];
  for (let y = 0; y < level.height; y++) for (let x = 0; x < level.width; x++) {
    const ch = level.map[y][x];
    const here = frame.x === x && frame.y === y;
    const starGone = ch === '*' && collected.has(`${x},${y}`);
    cells.push(
      <div key={`${x},${y}`} data-cell={`${x},${y}`} style={{ aspectRatio: '1', display: 'grid', placeItems: 'center', fontSize: 'clamp(1.2rem, 6vw, 2rem)', background: ch === '#' ? 'var(--line)' : 'var(--surface)', borderRadius: 10, boxShadow: 'inset 0 0 0 2px var(--line)' }}>
        {here ? <span data-testid="robot" aria-label={`Robot facing ${['up', 'right', 'down', 'left'][frame.dir]}`}>🤖{ARROW[frame.dir]}</span> : ch === '#' ? '🧱' : ch === 'G' ? '🏁' : ch === '*' && !starGone ? '⭐' : ''}
      </div>,
    );
  }

  return (
    <>
      <div className="row between">
        <button className="ghost small" onClick={onBack}>← All levels</button>
        <span className="chip">Level {level.id}</span>
      </div>
      <h2 style={{ marginBottom: 0 }}>{level.name}</h2>
      <p style={{ margin: '4px 0' }}>{level.hint}</p>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${level.width}, 1fr)`, gap: 4, maxWidth: 480 }} data-testid="robot-grid">{cells}</div>
      {frame.stars > 0 && <p>⭐ Stars: {frame.stars}</p>}

      <section className="card">
        <h3 style={{ marginTop: 0 }}>Your program <small>({blocks} of {level.maxBlocks} blocks)</small></h3>
        <div className="row" data-testid="robot-program" style={{ minHeight: 44 }}>
          {program.length === 0 && <small>Add blocks below.</small>}
          {program.map((c, i) => c.cmd === 'repeat'
            ? <span key={i} className="chip warn">🔁 Repeat {c.times}× [ {c.body.map(label).join(', ') || '…'} ]</span>
            : <span key={i} className="chip">{label(c.cmd)}</span>)}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button onClick={() => add('forward')} disabled={running || full} data-testid="cmd-forward">⬆ Forward</button>
          <button onClick={() => add('left')} disabled={running || full} data-testid="cmd-left">↶ Left</button>
          <button onClick={() => add('right')} disabled={running || full} data-testid="cmd-right">↷ Right</button>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          {!open
            ? [2, 3, 5, 7].map((n) => <button key={n} className="ghost small" onClick={() => startRepeat(n)} disabled={running || blocks + 1 > level.maxBlocks} data-testid={`repeat-${n}`}>🔁 Repeat {n}×</button>)
            : <button className="ghost small" onClick={() => setOpen(null)} data-testid="end-repeat">✔ Done with Repeat</button>}
          <button className="ghost small" onClick={undo} disabled={running}>Undo</button>
          <button className="ghost small" onClick={clear} disabled={running}>Clear</button>
        </div>
        <div style={{ marginTop: 14 }}>
          <button onClick={run} disabled={running || program.length === 0} data-testid="robot-run">▶ Run</button>
        </div>
        {msg && <p role="status" data-testid="robot-msg" className={`msg ${msg.kind}`}>{msg.text}</p>}
        {won && <button onClick={onNext} data-testid="robot-next">{level.id < LEVELS.length ? 'Next level →' : 'All levels'}</button>}
      </section>
    </>
  );
}
