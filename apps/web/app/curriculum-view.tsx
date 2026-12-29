'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';

interface ToolInfo extends CourseInfo { toolKey: string; features: string[]; finalProject: string; outline: (Week & { tasks: string[]; check: string })[] }
interface Week { week: number; title: string; goal: string; tool: string }
export interface CourseInfo { id: string; title: string; path: 'kids' | 'adult' | 'both'; position: number; band: string; level: string; free: boolean; weeks: number; summary: string; outcomes: string[]; outline: Week[]; live: boolean; code: string | null; trackName: string | null; ages: string | null; studio: string | null; detail: string | null; projects: string[]; offline: string | null; framework?: string | null }
const BAND: Record<string, string> = { '7-12': 'Ages 7 to 12', '13-17': 'Ages 13 to 17', adult: 'Adults', all: 'Everyone' };

/** The whole curriculum: the fixed path for children and teens, and the courses adults can order themselves. */
export function CurriculumView() {
  const [courses, setCourses] = useState<CourseInfo[] | null>(null);
  const [error, setError] = useState('');
  const [which, setWhich] = useState<'kids' | 'adult' | 'tools'>('kids');
  const [tools, setTools] = useState<ToolInfo[]>([]);
  useEffect(() => { api<{ courses: CourseInfo[]; toolCourses?: ToolInfo[] }>('GET', '/curriculum').then((r) => { setCourses(r.courses); setTools(r.toolCourses ?? []); }).catch(() => setError('The curriculum could not load. Check your connection and try again.')); }, []);
  if (error) return <section><p className="error">{error}</p></section>;
  if (!courses) return <section><p>Loading the curriculum…</p></section>;
  const list = which === 'tools' ? [] : courses.filter((c) => (c.path === which || c.path === 'both')).sort((a, b) => a.position - b.position);
  return (
    <section data-testid="curriculum">
      <div className="row" style={{ gap: 8, marginBottom: 12 }}>
        <button className={which === 'kids' ? '' : 'ghost'} onClick={() => setWhich('kids')} data-testid="cur-kids">Children and teens</button>
        <button className={which === 'adult' ? '' : 'ghost'} onClick={() => setWhich('adult')} data-testid="cur-adult">Adults</button>
        <button className={which === 'tools' ? '' : 'ghost'} onClick={() => setWhich('tools')} data-testid="cur-tools">Tool studio</button>
      </div>
      {which === 'tools' && <ToolList tools={tools} />}
      {which !== 'tools' && <p className="note">{which === 'kids' ? 'Children follow these courses in order. Each one runs six weeks, and the first is free. Courses marked 14+ are on both paths.' : 'Adults choose the order, one course at a time. Each one runs six weeks, and the first is free. Courses marked 14+ are on both paths.'}</p>}
      <ol style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 12 }}>
        {list.map((c, i) => (
          <li key={c.id} className="card" data-testid={`course-${c.id}`}>
            <details>
              <summary style={{ cursor: 'pointer', display: 'block' }}>
                <div><b>{which === 'kids' ? `${i + 1}. ` : ''}{c.title}</b></div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '6px 0' }}>
                  {c.code && <span className="chip">Course {c.code}</span>}<span className="chip">{c.ages ?? BAND[c.band]}</span><span className="chip">{c.weeks} weeks</span>
                  {c.free && <span className="chip">Free</span>}{c.live ? <span className="status live">Live now</span> : <span className="status soon">Coming soon</span>}
                </div>
                <div><small>{c.summary}</small></div>
              </summary>
              {c.trackName && <p className="note">Track: {c.trackName}</p>}
              {c.detail && <p>{c.detail}</p>}
              {c.framework && <p data-testid={`framework-${c.id}`}><b>Lines up with:</b> {c.framework}</p>}
              {c.studio && <p><b>Studio tool:</b> {c.studio}{c.offline ? ` · Offline: ${c.offline}` : ''}</p>}
              <h4>You will be able to</h4>
              <ul>{c.outcomes.map((o) => <li key={o}>{o}</li>)}</ul>
              {c.projects.length > 0 && <><h4>Key projects</h4><ul>{c.projects.map((p) => <li key={p}>{p}</li>)}</ul></>}
              <h4>Week by week</h4>
              <ol>{c.outline.map((w) => <li key={w.week}><b>{w.title}</b>: {w.goal} <small>(practical in {w.tool})</small></li>)}</ol>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** In-depth courses, one per tool: mostly hands-on tasks, a feature checklist and a final project. */
function ToolList({ tools }: { tools: ToolInfo[] }) {
  return (
    <>
      <p className="note">One in-depth course for each tool we use. About 90% is hands-on practice, every feature of the tool is used, and each course ends with a project you can show. Open them in any order from your Tool studio.</p>
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 12 }}>
        {tools.map((c) => (
          <li key={c.id} className="card" data-testid={`tool-${c.toolKey}`}>
            <details>
              <summary style={{ cursor: 'pointer', display: 'block' }}>
                <div><b>{c.title}</b></div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '6px 0' }}>
                  <span className="chip">{c.ages}</span><span className="chip">{c.weeks} weeks</span>{c.live ? <span className="status live">Live now</span> : <span className="status soon">Coming soon</span>}
                </div>
                <div><small>{c.summary}</small></div>
              </summary>
              <h4>Week by week</h4>
              <ol>{c.outline.map((w) => (
                <li key={w.week}><b>{w.title}</b>: {w.goal}
                  <ul>{w.tasks.map((t) => <li key={t}>{t}</li>)}</ul>
                  <small>Quick check: {w.check}</small>
                </li>))}
              </ol>
              <h4>Every feature you will use</h4>
              <p>{c.features.join(' · ')}</p>
              <h4>Your project</h4>
              <p>{c.finalProject}</p>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
