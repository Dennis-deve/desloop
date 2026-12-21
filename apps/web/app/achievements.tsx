'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { saveNudgeState } from '../lib/nudge-state';

interface Data {
  xp: number; level: number; xpIntoLevel: number; xpForNext: number;
  streak: { current: number; best: number };
  badges: { key: string; name: string; description: string; earned: boolean }[];
}
const KEY = 'desloop.achievements';

/** XP, level, streak and badges. Remembered on the device so it still shows offline. */
export function Achievements() {
  const [d, setD] = useState<Data | null>(() => { try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch { return null; } });
  useEffect(() => {
    api<Data>('GET', '/me/achievements').then((x) => { setD(x); void saveNudgeState({ streak: x.streak.current }); try { localStorage.setItem(KEY, JSON.stringify(x)); } catch { /* ignore */ } }).catch(() => {});
  }, []);
  if (!d) return null;
  const pct = Math.round((d.xpIntoLevel / d.xpForNext) * 100);
  return (
    <section className="card" data-testid="achievements">
      <div className="row between">
        <h2 style={{ margin: 0 }}>⭐ Level {d.level}</h2>
        <span className="chip warn">🔥 {d.streak.current} day streak</span>
      </div>
      <div className="bar" style={{ margin: '10px 0 4px' }} aria-label={`${pct} percent to the next level`}><span style={{ width: `${pct}%` }} /></div>
      <small>{d.xp} XP · {d.xpForNext - d.xpIntoLevel} more for level {d.level + 1}</small>
      <div className="row" style={{ marginTop: 12 }}>
        {d.badges.map((b) => (
          <span key={b.key} title={b.description} className={`chip ${b.earned ? 'good' : ''}`} style={b.earned ? undefined : { opacity: 0.55 }}>
            {b.earned ? '🏅' : '🔒'} {b.name}
          </span>
        ))}
      </div>
    </section>
  );
}
