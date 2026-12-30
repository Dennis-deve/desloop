'use client';
import { useEffect, useState } from 'react';
import { API_URL, getAccessToken, loadTokens } from '../lib/session';

interface Ann { id: string; title: string; body: string; level: string }
const ICON: Record<string, string> = { info: '📣', success: '🎉', warning: '⚠️', maintenance: '🛠️' };

/** A notice from the team, at the top of the app. Maintenance notices cannot be closed; the others can, and stay closed on this device. */
export function AnnouncementBanner() {
  const [items, setItems] = useState<Ann[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  useEffect(() => {
    try { setGone(JSON.parse(localStorage.getItem('desloop-ann-gone') || '[]')); } catch { /* ignore */ }
    let off = false;
    (async () => {
      try {
        const headers: Record<string, string> = {};
        const signedIn = !!loadTokens();
        if (signedIn) headers.authorization = `Bearer ${await getAccessToken()}`;
        const r = await fetch(`${API_URL}/announcements/${signedIn ? 'mine' : 'active'}`, { headers });
        if (r.ok && !off) setItems((await r.json()).announcements ?? []);
      } catch { /* a banner is never worth an error */ }
    })();
    return () => { off = true; };
  }, []);
  const shown = items.filter((a) => a.level === 'maintenance' || !gone.includes(a.id));
  if (!shown.length) return null;
  const close = (id: string) => { const next = [...gone, id].slice(-50); setGone(next); try { localStorage.setItem('desloop-ann-gone', JSON.stringify(next)); } catch { /* ignore */ } };
  return (
    <div data-no-motion data-testid="announcements" role="region" aria-label="Notices">
      {shown.map((a) => (
        <div key={a.id} role={a.level === 'maintenance' || a.level === 'warning' ? 'alert' : 'status'} className={`msg ${a.level === 'warning' || a.level === 'maintenance' ? 'error' : 'ok'}`} style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '6px auto', maxWidth: 1000 }}>
          <span aria-hidden>{ICON[a.level] ?? '📣'}</span>
          <span style={{ flex: 1 }}><strong>{a.title}</strong>{a.body ? <> {a.body}</> : null}</span>
          {a.level !== 'maintenance' && <button className="ghost" aria-label="Close this notice" onClick={() => close(a.id)}>✕</button>}
        </div>
      ))}
    </div>
  );
}
