'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';

interface Step { key: string; title: string; hint: string; done: boolean }
interface FW { active: boolean; steps: Step[]; doneCount: number; next: Step | null }

const TOUR_KEY = 'desloop.tour.seen';
const read = () => { try { return localStorage.getItem(TOUR_KEY) === '1'; } catch { return false; } };
const mark = () => { try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* private window: the tour just shows again */ } };

/** A short tour for a new learner. Four small cards, skippable, never shown again once finished. */
function Tour({ adult, onClose }: { adult: boolean; onClose: () => void }) {
  const cards = [
    { icon: '📚', title: 'Lessons', body: 'Short lessons you can do offline. Read a little, try it yourself, then answer a quick question.' },
    { icon: '🛠️', title: 'Practicals', body: adult ? 'Some lessons send you to a real tool, like GitHub or Colab. Bring back the link and it is saved to your projects.' : 'Some lessons send you to a real tool, like Scratch. Bring back your link and your parent can see what you made.' },
    { icon: '🤖', title: 'Your mentor', body: 'Stuck? Ask the mentor. It explains in plain words and shows how the idea is used in real life.' },
    { icon: '🔥', title: adult ? 'Your streak' : 'Your spark', body: 'Learn a little each day to keep it glowing. Reminders are gentle and work even without internet.' },
  ];
  const [i, setI] = useState(0);
  const c = cards[i];
  return (
    <div className="card" role="dialog" aria-label="Quick tour" data-testid="tour">
      <p style={{ fontSize: '2rem', margin: 0 }} aria-hidden>{c.icon}</p>
      <h3 style={{ margin: '4px 0' }}>{c.title}</h3>
      <p>{c.body}</p>
      <p className="row" style={{ gap: 8 }}>
        {i > 0 && <button className="ghost small" onClick={() => setI(i - 1)}>Back</button>}
        {i < cards.length - 1 ? <button className="small" onClick={() => setI(i + 1)} data-testid="tour-next">Next</button> : <button className="small" onClick={() => { mark(); onClose(); }} data-testid="tour-done">Got it</button>}
        <button className="ghost small" onClick={() => { mark(); onClose(); }}>Skip</button>
        <span className="note">{i + 1} of {cards.length}</span>
      </p>
    </div>
  );
}

/** The first-week checklist: shows for the first two weeks, then goes away by itself. */
export function FirstWeek({ adult, onStartLesson }: { adult: boolean; onStartLesson: (wantsProject: boolean) => void }) {
  const [fw, setFw] = useState<FW | null>(null);
  const [tour, setTour] = useState(false);
  useEffect(() => { api<FW>('GET', '/notify/first-week').then(setFw).catch(() => undefined); setTour(!read()); }, []);
  if (!fw?.active) return null;
  const pct = Math.round((fw.doneCount / fw.steps.length) * 100);
  const startable = fw.next && ['lesson', 'project', 'three-lessons'].includes(fw.next.key);
  return (
    <section className="card" data-testid="first-week" aria-label="Your first week">
      <h2 style={{ marginTop: 0 }}>🌱 Your first week</h2>
      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} style={{ height: 10, borderRadius: 99, background: 'var(--line)', overflow: 'hidden' }}><div style={{ width: `${pct}%`, height: '100%', background: 'var(--brand, #6c5ce7)' }} /></div>
      <p className="note">{fw.doneCount} of {fw.steps.length} done</p>
      {tour ? <Tour adult={adult} onClose={() => setTour(false)} /> : <p><button className="ghost small" onClick={() => setTour(true)}>30-second tour</button></p>}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {fw.steps.map((s) => (
          <li key={s.key} data-testid={`fw-${s.key}`} style={{ margin: '8px 0', opacity: s.done ? 0.65 : 1 }}>
            <span aria-hidden>{s.done ? '✅' : '⬜'}</span> <b>{s.title}</b>{s.done && <span className="note"> done</span>}
            {!s.done && s === fw.next && <><br /><small>{s.hint}</small></>}
          </li>
        ))}
      </ul>
      {startable && <button onClick={() => onStartLesson(fw.next!.key === 'project')} data-testid="fw-start">{fw.next!.key === 'project' ? 'Open a lesson with a practical' : 'Start the next lesson'}</button>}
    </section>
  );
}
