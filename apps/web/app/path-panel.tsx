'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Msg, errText } from './ui-bits';

interface PCourse { id: string; title: string; summary: string; weeks: number; free: boolean; status: 'complete' | 'current' | 'locked'; lock: string | null; progress: { done: number; total: number } }
interface TCourse { id: string; toolKey: string; toolName: string; title: string; summary: string; weeks: number; free: boolean; status: 'open' | 'complete'; lock: string | null; lessons: { id: string; title: string; done: boolean }[]; progress: { done: number; total: number } }
interface PathView { mode: 'fixed' | 'chosen'; canChoose: boolean; entitled: boolean; courses: PCourse[]; tools?: TCourse[] }

const WHY: Record<string, (adult: boolean) => string> = {
  payment_required: (a) => (a ? 'Your free course is done. Choose a plan to keep going.' : 'Your free course is done. Ask a parent to choose a plan so you can keep going.'),
  finish_previous: () => 'Opens when you finish the course before it.',
  one_at_a_time: () => 'Opens when you finish the course you are on.',
  coming_soon: () => 'Coming soon.',
};

/** The learner's path: kids follow one order, adults choose theirs, one course at a time. */
export function PathPanel({ adult, onChanged }: { adult: boolean; onChanged?: () => void }) {
  const [v, setV] = useState<PathView | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => { try { setV(await api<PathView>('GET', '/path')); } catch { /* offline: the lesson list still works */ } }, []);
  useEffect(() => { void load(); }, [load]);
  if (!v || (v.courses.length === 0 && !(v.tools?.length))) return null;

  const movable = v.canChoose ? v.courses.filter((c) => c.status !== 'complete') : [];
  async function move(id: string, dir: -1 | 1) {
    if (!v) return;
    const ids = v.courses.filter((c) => c.lock !== 'coming_soon').map((c) => c.id);
    const i = ids.indexOf(id); const j = i + dir;
    const firstOpen = ids.findIndex((x) => v.courses.find((c) => c.id === x)!.status !== 'complete');
    if (j < firstOpen || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try { setV(await api<PathView>('PUT', '/path/plan', { courseIds: ids })); setError(''); onChanged?.(); } catch (e) { setError(errText(e)); }
  }
  return (<>
    {v.courses.length > 0 && (
    <section className="card" data-testid="path-panel" aria-label="Your learning path">
      <h2 style={{ marginTop: 0 }}>🗺️ Your learning path</h2>
      <p><small>{v.canChoose ? 'You choose the order. You study one course at a time, and the first course is free.' : 'Courses open one after another. The first course is free.'}</small></p>
      <Msg error={error} />
      <ol style={{ paddingLeft: 18, display: 'grid', gap: 10 }}>
        {v.courses.map((c) => (
          <li key={c.id} data-testid={`course-${c.id}`}>
            <b>{c.status === 'complete' ? '✅ ' : c.status === 'current' ? '▶️ ' : '🔒 '}{c.title}</b>{' '}
            {c.free && <span className="chip good">Free</span>} <small>about {c.weeks} weeks</small>
            {c.progress.total > 0 && <div className="bar" aria-hidden><span style={{ width: `${Math.round((c.progress.done / c.progress.total) * 100)}%` }} /></div>}
            {c.summary && <div><small>{c.summary}</small></div>}
            {c.lock && <div><small>{WHY[c.lock]?.(adult)}</small>{c.lock === 'payment_required' && adult && <> <a className="btn-link small" href="/plan">See plans</a></>}</div>}
            {movable.some((m) => m.id === c.id) && c.lock !== 'coming_soon' && (
              <span className="row" style={{ gap: 6 }}>
                <button className="ghost small" onClick={() => move(c.id, -1)} aria-label={`Move ${c.title} earlier`}>↑ Earlier</button>
                <button className="ghost small" onClick={() => move(c.id, 1)} aria-label={`Move ${c.title} later`}>↓ Later</button>
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
    )}
    {!!v.tools?.length && <ToolStudio tools={v.tools} adult={adult} />}
  </>);
}

/** The Tool studio shelf: in-depth, mostly hands-on courses on one tool each. They open in any order. */
function ToolStudio({ tools, adult }: { tools: TCourse[]; adult: boolean }) {
  return (
    <section className="card" data-testid="tool-studio" aria-label="Tool studio">
      <h2 style={{ marginTop: 0 }}>🧰 Tool studio</h2>
      <p><small>Pick a tool and learn all of it by doing. Each course is mostly hands-on practice and ends with a project you can show. Open them in any order.</small></p>
      <ul style={{ paddingLeft: 0, listStyle: 'none', display: 'grid', gap: 12 }}>
        {tools.map((c) => {
          const next = c.lessons.find((l) => !l.done) ?? c.lessons[0];
          return (
            <li key={c.id} data-testid={`tool-course-${c.toolKey}`}>
              <b>{c.status === 'complete' ? '✅ ' : ''}{c.title}</b> <span className="chip">{c.toolName}</span> <small>about {c.weeks} weeks</small>
              {c.progress.total > 0 && <div className="bar" aria-hidden><span style={{ width: `${Math.round((c.progress.done / c.progress.total) * 100)}%` }} /></div>}
              <div><small>{c.summary}</small></div>
              {c.lock ? <div><small>{WHY[c.lock]?.(adult)}</small>{c.lock === 'payment_required' && <> <a className="btn-link small" href="/plan">See plans</a></>}</div>
                : next && <a className="btn-link small" href={`/learn/lesson/${next.id}`}>{c.progress.done > 0 ? 'Keep going' : 'Start'}</a>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Admin: define the courses and their order. A lesson joins a course through its `course` field in the studio. */
export function CoursesAdmin() {
  const [rows, setRows] = useState<any[]>([]);
  const [f, setF] = useState({ id: '', title: '', summary: '', position: '2', audience: 'all', free: false, weeks: '4' });
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const load = useCallback(async () => { try { setRows((await api<{ courses: any[] }>('GET', '/path/courses')).courses); } catch (e) { setError(errText(e)); } }, []);
  useEffect(() => { void load(); }, [load]);
  return (
    <section className="card" data-testid="courses-admin">
      <h3>Courses and curriculum order</h3>
      <p><small>Children follow the order below. Adults choose their own order. Mark exactly one early course as free. Put a lesson in a course by setting its course id in the lesson draft. A course with no lessons shows as "coming soon".</small></p>
      <Msg error={error} ok={ok} />
      <ul>{rows.map((c) => <li key={c.id}>{c.position}. <b>{c.title}</b> ({c.id}) · {c.audience} · {c.free ? 'free' : 'paid'} · ~{c.weeks} weeks{c.active ? '' : ' · off'}</li>)}</ul>
      <form style={{ display: 'grid', gap: 8 }} onSubmit={async (e) => {
        e.preventDefault(); setError(''); setOk('');
        try {
          await api('PUT', `/path/courses/${f.id.trim()}`, { title: f.title.trim(), summary: f.summary.trim(), position: Number(f.position), audience: f.audience, free: f.free, weeks: Number(f.weeks), active: true });
          setOk('Course saved.'); await load();
        } catch (x) { setError(errText(x)); }
      }}>
        <input placeholder="Course id (letters, digits, dashes)" value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} aria-label="Course id" data-testid="crs-id" />
        <input placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Title" data-testid="crs-title" />
        <input placeholder="Short summary" value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} aria-label="Summary" />
        <label>Order number <input inputMode="numeric" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></label>
        <label>For <select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}><option value="all">Everyone</option><option value="kids">Children</option><option value="adult">Adults</option></select></label>
        <label>About how many weeks <input inputMode="numeric" value={f.weeks} onChange={(e) => setF({ ...f, weeks: e.target.value })} /></label>
        <label><input type="checkbox" checked={f.free} onChange={(e) => setF({ ...f, free: e.target.checked })} /> Free course</label>
        <button disabled={f.id.trim().length < 2 || f.title.trim().length < 3} data-testid="crs-save">Save course</button>
      </form>
    </section>
  );
}
