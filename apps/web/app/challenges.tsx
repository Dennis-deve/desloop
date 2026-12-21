'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';

interface Data { weekStart: string; weekEnd: string; completed: number; challenges: { key: string; emoji: string; title: string; why: string; target: number; unit: string; progress: number; done: boolean }[] }
const KEY = 'desloop.challenges';

/** This week's personal goals. Only the learner's own progress is shown; remembered on the device for offline. */
export function Challenges() {
  const [d, setD] = useState<Data | null>(() => { try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch { return null; } });
  useEffect(() => {
    api<Data>('GET', '/me/challenges').then((x) => { setD(x); try { localStorage.setItem(KEY, JSON.stringify(x)); } catch { /* ignore */ } }).catch(() => {});
  }, []);
  if (!d) return null;
  return (
    <section className="card" data-testid="challenges">
      <div className="row between">
        <h2 style={{ margin: 0 }}>🏆 This week's challenges</h2>
        <span className="chip good">{d.completed} of {d.challenges.length} done</span>
      </div>
      <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 10 }}>
        {d.challenges.map((c) => (
          <li key={c.key} data-testid={`challenge-${c.key}`} title={c.why}>
            <div className="row between"><span>{c.done ? '✅' : c.emoji} <b>{c.title}</b></span><small>{c.progress}/{c.target} {c.unit}</small></div>
            <div className="bar" aria-label={`${c.progress} of ${c.target}`}><span style={{ width: `${Math.round((c.progress / c.target) * 100)}%` }} /></div>
          </li>
        ))}
      </ul>
      <small>These goals are just for you. Nobody is ranked against anybody else.</small>
    </section>
  );
}
