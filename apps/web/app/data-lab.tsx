'use client';
import { useMemo, useState } from 'react';
import { MAX_ROWS, SAMPLES, describe, isNumericColumn, parseCsv } from '../lib/data';

/** Explore numbers: pick a dataset or paste your own, see a chart and the key facts. All on the device. */
export function DataLab({ onExit, adult = false }: { onExit: () => void; adult?: boolean }) {
  const samples = SAMPLES.filter((s) => adult || !s.adult);
  const [csv, setCsv] = useState(samples[0].csv);
  const [sample, setSample] = useState<string | null>(samples[0].key);
  const table = useMemo(() => parseCsv(csv), [csv]);
  const numeric = table.headers.map((_, i) => i).filter((i) => isNumericColumn(table, i));
  const labelCols = table.headers.map((_, i) => i).filter((i) => !numeric.includes(i));
  const [valueCol, setValueCol] = useState(1);
  const vc = numeric.includes(valueCol) ? valueCol : numeric[0];
  const lc = labelCols[0] ?? 0;

  const points = vc === undefined ? [] : table.rows.map((r) => ({ label: r[lc] || '(none)', v: Number(r[vc]) })).filter((p) => Number.isFinite(p.v));
  const stats = describe(points.map((p) => p.v));
  const max = Math.max(...points.map((p) => p.v), 1);
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
  const current = samples.find((s) => s.key === sample);

  return (
    <>
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>📊 Data lab</h2>
      <section className="card reallife">
        <h3>🌍 Why this matters</h3>
        <p style={{ margin: 0 }}>{current?.why ?? 'Banks, hospitals, farms and sports teams all make decisions by looking at numbers. A chart turns a long list into something you can understand at a glance.'}</p>
      </section>

      <section className="card">
        <h3 style={{ marginTop: 0 }}>1. Pick some data</h3>
        <div className="row">
          {samples.map((s) => <button key={s.key} className={sample === s.key ? '' : 'ghost'} onClick={() => { setSample(s.key); setCsv(s.csv); }} data-testid={`sample-${s.key}`}>{s.name}</button>)}
        </div>
        <small>These practice numbers are made up for learning.</small>
        <label style={{ marginTop: 10 }}>Or paste your own (a header row, then one row per line, commas between columns. Up to {MAX_ROWS} rows.)
          <textarea className="code" rows={5} value={csv} spellCheck={false} data-testid="csv" onChange={(e) => { setCsv(e.target.value); setSample(null); }} />
        </label>
      </section>

      <section className="card">
        <h3 style={{ marginTop: 0 }}>2. Look at it</h3>
        {numeric.length === 0 || points.length === 0 ? (
          <p className="msg info">I need at least one column of numbers and one row. Check your data.</p>
        ) : (
          <>
            {numeric.length > 1 && (
              <label>Which numbers?
                <select value={vc} onChange={(e) => setValueCol(Number(e.target.value))}>{numeric.map((i) => <option key={i} value={i}>{table.headers[i]}</option>)}</select>
              </label>
            )}
            <div data-testid="chart" role="img" aria-label={`Bar chart of ${table.headers[vc]} by ${table.headers[lc]}`} style={{ display: 'grid', gap: 6, marginTop: 10 }}>
              {points.map((p, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(70px, 30%) 1fr 56px', gap: 8, alignItems: 'center' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.label}</span>
                  <div className="bar"><span style={{ width: `${Math.max(2, (p.v / max) * 100)}%`, background: 'var(--brand)' }} /></div>
                  <b style={{ textAlign: 'right' }}>{fmt(p.v)}</b>
                </div>
              ))}
            </div>
            {stats && (
              <ul data-testid="stats" className="row" style={{ listStyle: 'none', padding: 0, marginTop: 14 }}>
                <li className="chip">Rows: {stats.count}</li>
                <li className="chip good">Biggest: {fmt(stats.max)}</li>
                <li className="chip warn">Smallest: {fmt(stats.min)}</li>
                <li className="chip">Average: {fmt(stats.mean)}</li>
                <li className="chip">Middle: {fmt(stats.median)}</li>
                <li className="chip">Total: {fmt(stats.total)}</li>
              </ul>
            )}
            <p className="panel-soft"><b>Ask yourself:</b> Which is the biggest? Which is the smallest? Is anything surprising? What would you do with this information?</p>
          </>
        )}
      </section>
    </>
  );
}
