'use client';
import { useMemo, useState } from 'react';
import { DATASETS, accuracy, predict, type Example } from '../lib/ml';

const COLORS = ['var(--brand)', 'var(--accent, #f59e0b)'];
const W = 360, H = 280, PAD = 32;

/** Teach a computer with examples, then test it. Everything runs on the device. */
export function MlLab({ onExit }: { onExit: () => void }) {
  const [ds, setDs] = useState(DATASETS[0]);
  const [train, setTrain] = useState<Example[]>(ds.train);
  const [k, setK] = useState(3);
  const [pick, setPick] = useState<{ x: number; y: number } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  const all = [...ds.train, ...ds.test];
  const [xmin, xmax] = [Math.min(...all.map((e) => e.x)) * 0.85, Math.max(...all.map((e) => e.x)) * 1.1];
  const [ymin, ymax] = [Math.min(...all.map((e) => e.y)) * 0.8, Math.max(...all.map((e) => e.y)) * 1.1];
  const sx = (x: number) => PAD + ((x - xmin) / (xmax - xmin)) * (W - PAD * 1.5);
  const sy = (y: number) => H - PAD - ((y - ymin) / (ymax - ymin)) * (H - PAD * 1.5);
  const ux = (px: number) => xmin + ((px - PAD) / (W - PAD * 1.5)) * (xmax - xmin);
  const uy = (py: number) => ymin + ((H - PAD - py) / (H - PAD * 1.5)) * (ymax - ymin);

  const result = useMemo(() => (pick ? predict(train, pick, k) : null), [pick, train, k]);
  const acc = useMemo(() => Math.round(accuracy(train, ds.test, k) * 100), [train, ds, k]);

  function click(e: React.MouseEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W, py = ((e.clientY - r.top) / r.height) * H;
    const p = { x: Math.round(ux(px) * 10) / 10, y: Math.round(uy(py) * 10) / 10 };
    if (adding) { setTrain((t) => [...t, { ...p, label: adding }]); setAdding(null); setPick(null); } else setPick(p);
  }
  function change(d: (typeof DATASETS)[number]) { setDs(d); setTrain(d.train); setPick(null); setAdding(null); }
  const colorOf = (l: string) => COLORS[ds.labels.indexOf(l as never) % 2];

  return (
    <>
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>🧠 ML lab</h2>
      <section className="card reallife">
        <h3>🌍 Why this matters</h3>
        <p style={{ margin: 0 }}>{ds.why} The computer is not told the rules. It learns from examples, and gets better with more good ones. Bad examples teach it the wrong thing!</p>
      </section>

      <section className="card">
        <div className="row">{DATASETS.map((d) => <button key={d.key} className={d.key === ds.key ? '' : 'ghost'} onClick={() => change(d)} data-testid={`ml-set-${d.key}`}>{d.name}</button>)}</div>
        <small>These practice examples are made up for learning.</small>
        <p style={{ marginBottom: 4 }}><b>1. Tap the chart</b> to ask the computer about a new thing. <b>2. Add examples</b> to teach it more.</p>
        <svg viewBox={`0 0 ${W} ${H}`} onClick={click} role="img" data-testid="ml-chart" aria-label="Scatter chart of examples" style={{ width: '100%', maxWidth: 480, background: 'var(--surface)', borderRadius: 12, cursor: 'crosshair', touchAction: 'manipulation' }}>
          <text x={W / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="currentColor">{ds.xName}</text>
          <text x={10} y={H / 2} fontSize="11" fill="currentColor" transform={`rotate(-90 10 ${H / 2})`} textAnchor="middle">{ds.yName}</text>
          {result?.neighbours.map((n, i) => <line key={i} x1={sx(pick!.x)} y1={sy(pick!.y)} x2={sx(n.x)} y2={sy(n.y)} stroke="currentColor" strokeDasharray="3 3" opacity=".5" />)}
          {train.map((e, i) => <circle key={i} cx={sx(e.x)} cy={sy(e.y)} r={7} fill={colorOf(e.label)} stroke="#fff" strokeWidth="1.5" />)}
          {pick && <text x={sx(pick.x)} y={sy(pick.y) + 6} textAnchor="middle" fontSize="20" data-testid="ml-pick">❓</text>}
        </svg>
        <div className="row" style={{ marginTop: 8 }}>
          {ds.labels.map((l, i) => <span key={l} className="chip"><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 5, background: COLORS[i], marginRight: 6 }} />{l}</span>)}
        </div>
        {result && <p role="status" data-testid="ml-answer" className="msg ok">The computer thinks it is a <b>{result.label}</b>. Its {result.neighbours.length} nearest examples voted: {Object.entries(result.votes).map(([l, n]) => `${l} ${n}`).join(', ')}.</p>}
      </section>

      <section className="card">
        <h3 style={{ marginTop: 0 }}>Teach it more</h3>
        <div className="row">
          {ds.labels.map((l) => <button key={l} className={adding === l ? '' : 'ghost'} onClick={() => setAdding(adding === l ? null : l)} data-testid={`ml-add-${l}`}>{adding === l ? `Now tap where a ${l} goes` : `➕ Add a ${l}`}</button>)}
          <button className="ghost" onClick={() => { setTrain(ds.train); setPick(null); }}>Start again</button>
        </div>
        <label style={{ marginTop: 12 }}>How many neighbours vote? <b>{k}</b>
          <input type="range" min={1} max={7} value={k} onChange={(e) => setK(Number(e.target.value))} aria-label="Number of neighbours" />
        </label>
        <p data-testid="ml-accuracy" style={{ marginBottom: 0 }}>🎯 On {ds.test.length} things it has never seen, it gets <b>{acc}%</b> right. ({train.length} examples to learn from.)</p>
      </section>
    </>
  );
}
