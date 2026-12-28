'use client';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { API_URL, getAccessToken } from '../lib/session';
import { Section } from './shell';

interface Person { id: string; kind: string; name: string; email: string; phone: string | null; country: string | null; city: string | null; organisation: string | null; message: string | null; details: Record<string, unknown>; source: string | null; status: string; notes: string | null; createdAt: string }
interface Data { people: Person[]; byKind: Record<string, number>; byStatus: Record<string, number>; total: number }
const KINDS: [string, string][] = [['', 'Everyone'], ['parent', 'Parents'], ['learner', 'Adult learners'], ['teacher', 'Teachers'], ['school', 'Schools'], ['team', 'Team applicants'], ['investor', 'Investors'], ['ambassador', 'Promoters']];
const STATUSES = ['new', 'contacted', 'interview', 'accepted', 'invited', 'declined', 'archived'];

/** The people who asked to join, apply or invest: filter them, move them along, keep notes and download the list. */
export function WaitlistAdmin() {
  const [kind, setKind] = useState(''); const [status, setStatus] = useState(''); const [search, setSearch] = useState('');
  const [data, setData] = useState<Data | null>(null); const [error, setError] = useState(''); const [open, setOpen] = useState<string | null>(null); const [note, setNote] = useState('');
  const load = useCallback(async () => {
    setError(''); const q = new URLSearchParams(); if (kind) q.set('kind', kind); if (status) q.set('status', status); if (search.trim()) q.set('search', search.trim());
    try { setData(await api<Data>('GET', `/admin/waitlist?${q}`)); } catch (e) { setError((e as Error).message); }
  }, [kind, status, search]);
  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);

  async function change(id: string, body: { status?: string; notes?: string }) {
    try { await api('PUT', `/admin/waitlist/${id}`, body); await load(); } catch (e) { setError((e as Error).message); }
  }
  async function download() {
    try {
      const r = await fetch(`${API_URL}/admin/waitlist.csv${kind ? `?kind=${kind}` : ''}`, { headers: { authorization: `Bearer ${await getAccessToken()}` } });
      if (!r.ok) throw new Error('Could not download the list');
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'desloop-waitlist.csv'; a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { setError((e as Error).message); }
  }
  const mailto = (p: Person) => `mailto:${p.email}?subject=${encodeURIComponent('desloop Academy')}&body=${encodeURIComponent(`Hello ${p.name.split(' ')[0]},\n\n`)}`;

  return (
    <Section title="📋 Waitlist and applications">
      <p style={{ marginTop: 0 }}>Everyone who joined the launch list, applied for the team, or asked about investing or promoting. Public pages: <a href="/waitlist">/waitlist</a>, <a href="/join-team">/join-team</a> and <a href="/invest">/invest</a>.</p>
      {data && <p className="row" style={{ gap: 8, flexWrap: 'wrap' }} data-testid="wl-stats"><span className="chip">Total {data.total}</span>{STATUSES.filter((s) => data.byStatus[s]).map((s) => <span key={s} className="chip">{s} {data.byStatus[s]}</span>)}</p>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <label>Group<select value={kind} onChange={(e) => setKind(e.target.value)} data-testid="wl-kind">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}{data && k ? ` (${data.byKind[k] ?? 0})` : ''}</option>)}</select></label>
        <label>Stage<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All stages</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label>Search<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email or school" /></label>
        <button className="ghost" onClick={download} data-testid="wl-csv">⬇ Download as spreadsheet</button>
      </div>
      {error && <p role="alert" className="msg error">{error}</p>}
      {data && data.people.length === 0 && <p className="note">Nobody here yet.</p>}
      {data && data.people.length > 0 && (
        <div style={{ overflowX: 'auto' }}><table data-testid="wl-table">
          <thead><tr><th>Who</th><th>Group</th><th>Where</th><th>Stage</th><th /></tr></thead>
          <tbody>{data.people.map((p) => (
            <Fragment key={p.id}>
              <tr data-testid={`wl-row-${p.kind}`}>
                <td><b>{p.name}</b><br /><small>{p.email}</small></td>
                <td>{p.kind}</td>
                <td>{[p.city, p.country].filter(Boolean).join(', ')}{p.organisation ? <><br /><small>{p.organisation}</small></> : null}</td>
                <td><select value={p.status} onChange={(e) => change(p.id, { status: e.target.value })} aria-label={`Stage for ${p.name}`}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                <td><button className="ghost small" onClick={() => { setOpen(open === p.id ? null : p.id); setNote(p.notes ?? ''); }}>{open === p.id ? 'Close' : 'Open'}</button></td>
              </tr>
              {open === p.id && <tr><td colSpan={5}>
                <p style={{ marginTop: 0 }}>{p.message || <i>No message.</i>}</p>
                {Object.keys(p.details).length > 0 && <ul>{Object.entries(p.details).map(([k, v]) => <li key={k}><b>{k}:</b> {String(v)}</li>)}</ul>}
                <p className="note">{p.phone ? `Phone: ${p.phone}. ` : ''}Joined {new Date(p.createdAt).toLocaleDateString()}{p.source ? ` · from ${p.source}` : ''}</p>
                <label>Your notes<textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} /></label>
                <div className="row" style={{ gap: 8 }}><button onClick={() => change(p.id, { notes: note })}>Save notes</button><a className="btn-link ghost" href={mailto(p)}>✉ Email</a></div>
              </td></tr>}
            </Fragment>
          ))}</tbody>
        </table></div>
      )}
    </Section>
  );
}
