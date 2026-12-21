'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Msg, errText, when } from './ui-bits';

export function Notifications() {
  const [list, setList] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api('GET', '/notifications').then((r) => setList(r.notifications)).catch((e) => setError(errText(e))); }, []);
  return (
    <div data-testid="alerts">
      <Msg error={error} />
      {list?.length === 0 && <p>Nothing yet. When a child finishes a lesson or earns a certificate, you will see it here, plus a short summary each week.</p>}
      {list?.map((n) => (
        <section className="card" key={n.id} style={n.readAt ? { opacity: 0.7 } : undefined}>
          <b>{n.kind === 'certificate' ? '🏅' : n.kind === 'weekly' ? '📅' : '🎉'} {n.title}</b>
          <p style={{ margin: '6px 0' }}>{n.body}</p>
          <small>{when(n.createdAt)}</small>{' '}
          {!n.readAt && <button className="ghost small" onClick={async () => { await api('POST', `/notifications/${n.id}/read`).catch(() => undefined); setList((l) => l!.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x))); }}>Mark read</button>}
        </section>
      ))}
    </div>
  );
}

export function Certificates() {
  const [list, setList] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api('GET', '/certificates').then((r) => setList(r.certificates)).catch((e) => setError(errText(e))); }, []);
  return (
    <div data-testid="certs">
      <Msg error={error} />
      {list?.length === 0 && <p>Finish every lesson in a track (HTML, CSS, JavaScript or Python) and your certificate appears here.</p>}
      {list?.map((c) => (
        <section className="card reallife" key={c.code} data-testid="cert">
          <h2 style={{ margin: 0 }}>🏅 {c.track.toUpperCase()} certificate</h2>
          <p>Awarded to <b>{c.holder}</b> on {new Date(c.issuedAt).toLocaleDateString()}.</p>
          <p>Anyone can check it is real at <code>/verify/{c.code}</code></p>
          <button className="ghost small" onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/verify/${c.code}`)}>Copy the check link</button>
        </section>
      ))}
    </div>
  );
}

export function VerifyCertificate({ code }: { code: string }) {
  const [r, setR] = useState<any>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => { fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}/verify/${encodeURIComponent(code)}`).then(async (x) => (x.ok ? setR(await x.json()) : setBad(true))).catch(() => setBad(true)); }, [code]);
  return (
    <main style={{ maxWidth: 640, margin: '40px auto' }} data-testid="verify">
      <h1>Certificate check</h1>
      {bad && <p className="msg error" role="alert">No certificate with that code. Check it was typed correctly.</p>}
      {r && <section className="card reallife"><h2 style={{ margin: 0 }}>✅ This certificate is real</h2><p>{r.holder} earned the <b>{r.track.toUpperCase()}</b> certificate on {new Date(r.issuedAt).toLocaleDateString()}.</p><p><small>Issued by {r.issuer}. Only a first name is shown, to protect young learners.</small></p></section>}
    </main>
  );
}
