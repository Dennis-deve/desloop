'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { API_URL } from '../../lib/session';

function Unsub() {
  const token = useSearchParams().get('t') ?? '';
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'bad'>('idle');
  useEffect(() => { document.title = 'Unsubscribe · desloop'; }, []);
  async function go() {
    setState('working');
    try { const r = await fetch(`${API_URL}/unsubscribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) }); setState(r.ok ? 'done' : 'bad'); } catch { setState('bad'); }
  }
  return (
    <main className="card" style={{ maxWidth: 520, margin: '40px auto' }} data-testid="unsubscribe">
      <h1 style={{ fontSize: '1.5rem' }}>Unsubscribe from news emails</h1>
      {state === 'done' ? <p role="status" className="msg ok">Done. We will not send you news emails any more. Important messages about your account, such as sign-in alerts, still come, and you can change those in your settings.</p>
        : state === 'bad' || !token ? <p role="alert" className="msg error">This link does not look right. Sign in, open Settings, and switch off “Send me news and tips by email”.</p>
        : <><p>Press the button to stop news and marketing emails from desloop Academy.</p><button onClick={go} disabled={state === 'working'}>{state === 'working' ? 'Working…' : 'Unsubscribe me'}</button></>}
    </main>
  );
}
export default function Page() { return <Suspense><Unsub /></Suspense>; }
