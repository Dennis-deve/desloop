'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { EventsAdmin } from './events-panel';
import { CoursesAdmin } from './path-panel';
import { ApprovedAnswersAdmin, ConnectionsAdmin, OlympiadsAdmin } from './olympiads-panel';
import { Msg, errText, when } from './ui-bits';

interface Me { roles: string[]; mfaEnabled: boolean; mfaRequired: boolean; active: boolean }
const RISK: Record<string, string> = { low: '🟢 low', medium: '🟡 medium', high: '🟠 high', critical: '🔴 critical' };

export function StaffConsole() {
  const [me, setMe] = useState<Me | null>(null);
  const [tab, setTab] = useState<'cases' | 'reviews' | 'roster' | 'events' | 'courses' | 'olympiads' | 'connections' | 'aianswers'>('cases');
  const [error, setError] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    api<Me>('GET', '/staff/me').then(setMe).catch((e) => setError(errText(e)));
    api('GET', '/staff/roster').then(() => setIsAdmin(true)).catch(() => undefined);
  }, []);
  if (error) return <Msg error={error} />;
  if (!me) return <p>Loading…</p>;
  if (!me.roles.length) return <p>You do not hold a staff role. The platform admin can appoint you.</p>;
  if (!me.active) return <section className="card"><Msg error="Staff tools need two-step sign-in. Turn it on under Settings, then come back." /></section>;
  return (
    <div data-testid="staff">
      <p className="msg ok">You are signed in as: <b>{me.roles.map((r) => r.replace('_', ' ')).join(', ')}</b>. Nothing here is done for you by the AI. The adviser suggests; you decide.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className={tab === 'cases' ? '' : 'ghost'} onClick={() => setTab('cases')} data-testid="tab-cases">Safeguarding cases</button>
        <button className={tab === 'reviews' ? '' : 'ghost'} onClick={() => setTab('reviews')} data-testid="tab-reviews">Review queues</button>
        {isAdmin && <button className={tab === 'roster' ? '' : 'ghost'} onClick={() => setTab('roster')} data-testid="tab-roster">Staff roster</button>}
        {isAdmin && <button className={tab === 'courses' ? '' : 'ghost'} onClick={() => setTab('courses')} data-testid="tab-courses">Courses</button>}
        {isAdmin && <button className={tab === 'olympiads' ? '' : 'ghost'} onClick={() => setTab('olympiads')} data-testid="tab-olympiads">Olympiads</button>}
        {isAdmin && <button className={tab === 'connections' ? '' : 'ghost'} onClick={() => setTab('connections')} data-testid="tab-connections">Connections</button>}
        {isAdmin && <button className={tab === 'aianswers' ? '' : 'ghost'} onClick={() => setTab('aianswers')} data-testid="tab-aianswers">AI answers</button>}
        {isAdmin && <button className={tab === 'events' ? '' : 'ghost'} onClick={() => setTab('events')} data-testid="tab-events">Events</button>}
      </div>
      {tab === 'cases' && <Cases />}
      {tab === 'reviews' && <Reviews />}
      {tab === 'roster' && isAdmin && <Roster />}
      {tab === 'events' && isAdmin && <EventsAdmin />}
      {tab === 'courses' && isAdmin && <CoursesAdmin />}
      {tab === 'olympiads' && isAdmin && <OlympiadsAdmin />}
      {tab === 'connections' && isAdmin && <ConnectionsAdmin />}
      {tab === 'aianswers' && isAdmin && <ApprovedAnswersAdmin />}
    </div>
  );
}

function Cases() {
  const [status, setStatus] = useState('open');
  const [list, setList] = useState<any[]>([]);
  const [canDecide, setCanDecide] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');
  const load = useCallback(async () => { try { const r = await api('GET', `/staff/cases?status=${status}`); setList(r.cases); setCanDecide(r.canDecide); setError(''); } catch (e) { setError(errText(e)); } }, [status]);
  useEffect(() => { void load(); }, [load]);
  if (open) return <CaseView id={open} onBack={() => { setOpen(null); void load(); }} />;
  return (
    <section className="card">
      <h3>Cases</h3>
      <Msg error={error} />
      <div className="row" style={{ gap: 8 }}>{['open', 'escalated', 'closed'].map((s) => <button key={s} className={status === s ? 'small' : 'ghost small'} onClick={() => setStatus(s)}>{s}</button>)}</div>
      {list.length === 0 && <p>No {status} cases{canDecide ? '' : ' that you can handle'}.</p>}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {list.map((c) => (
          <li key={c.id} className="card" data-testid="case-row">
            <b>{RISK[c.risk]}</b> · {c.source} · {c.band ?? 'no band'} · {when(c.createdAt)}
            <p style={{ margin: '6px 0' }}>{c.summary}</p>
            <button className="small" onClick={() => setOpen(c.id)} data-testid="open-case">Open</button>
          </li>
        ))}
      </ul>
      <h4>Open a case yourself</h4>
      <textarea rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="What happened? Do not paste a child's private words." />
      <button disabled={summary.trim().length < 10} onClick={async () => { try { await api('POST', '/staff/cases', { summary: summary.trim() }); setSummary(''); await load(); } catch (e) { setError(errText(e)); } }}>Open case</button>
    </section>
  );
}

function CaseView({ id, onBack }: { id: string; onBack: () => void }) {
  const [d, setD] = useState<any>(null);
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const load = useCallback(async () => { try { setD(await api('GET', `/staff/cases/${id}`)); setError(''); } catch (e) { setError(errText(e)); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  const act = (fn: () => Promise<unknown>, msg: string) => async () => { setError(''); setOk(''); try { await fn(); setOk(msg); setNote(''); await load(); } catch (e) { setError(errText(e)); } };
  if (!d) return <section className="card"><button className="ghost small" onClick={onBack}>← Cases</button><Msg error={error} /></section>;
  const c = d.case;
  const closed = c.status === 'closed';
  return (
    <section className="card" data-testid="case-view">
      <button className="ghost small" onClick={onBack}>← Cases</button>
      <h3>{RISK[c.risk]} · {c.status}</h3>
      <p>{c.summary}</p>
      <Msg error={error} ok={ok} />
      <div className="card reallife">
        <h4>🤖 Adviser (advice only)</h4>
        <p style={{ marginTop: 0 }}><small>{d.advice.note} Its rating was <b>{c.aiRisk ?? 'not available'}</b>.</small></p>
        <ul>{d.advice.reasons.map((r: string, i: number) => <li key={i}>{r}</li>)}</ul>
        <ol>{d.advice.steps.map((r: string, i: number) => <li key={i}>{r}</li>)}</ol>
      </div>
      {d.subject && (
        <div className="card" data-testid="subject">
          <h4>Who (lead only, this view is recorded)</h4>
          <p>{d.subject.name} · {d.subject.role} · {d.subject.ageBand ?? 'adult'} · account {d.subject.status}</p>
          {d.subject.parents?.length > 0 && <p>Parent or guardian: {d.subject.parents.map((p: any) => `${p.name} <${p.email}>`).join(', ')}</p>}
        </div>
      )}
      <h4>Notes</h4>
      <ul>{d.notes.map((n: any) => <li key={n.id}><small>{when(n.createdAt)} · {n.kind} · {n.author ?? 'system'}</small><br />{n.body}</li>)}</ul>
      {!closed && (
        <>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note or the reason for escalating" data-testid="case-note" />
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="ghost small" disabled={note.trim().length < 2} onClick={act(() => api('POST', `/staff/cases/${id}/note`, { body: note.trim() }), 'Note added.')}>Add note</button>
            <button className="ghost small" disabled={note.trim().length < 2} onClick={act(() => api('POST', `/staff/cases/${id}/escalate`, { body: note.trim() }), 'Escalated to the safeguarding lead.')} data-testid="escalate">Escalate to lead</button>
            <button className="ghost small" onClick={act(() => api('POST', `/staff/cases/${id}/reassess`), 'Asked the adviser again. The risk can only go up.')}>Ask the adviser again</button>
          </div>
          {d.canDecide && (
            <div className="card">
              <h4>Your decision (final)</h4>
              <textarea rows={2} value={decision} onChange={(e) => setDecision(e.target.value)} placeholder="What did you decide, and why? (at least 10 characters)" data-testid="case-decision" />
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button disabled={decision.trim().length < 10} onClick={act(() => api('POST', `/staff/cases/${id}/decide`, { outcome: 'close', decision: decision.trim() }), 'Case closed.')} data-testid="close-case">Close case</button>
                {c.subject !== null && d.subject && <button className="ghost" disabled={decision.trim().length < 10} onClick={act(() => api('POST', `/staff/cases/${id}/decide`, { outcome: 'close_and_suspend', decision: decision.trim() }), 'Closed, and the account is suspended.')}>Close and suspend the account</button>}
              </div>
            </div>
          )}
        </>
      )}
      {closed && <p><b>Decision:</b> {c.decision}</p>}
    </section>
  );
}

interface QueueDef { title: string; path: string; pick: (d: any) => any[]; line: (i: any) => string; actions: { label: string; path: (i: any) => string; body?: unknown }[] }
const QUEUES: QueueDef[] = [
  { title: 'Community posts', path: '/social/moderation', pick: (d) => d.items, line: (i) => `[${i.band}] ${i.body}${i.reports ? ` — ${i.reports} report(s): ${i.reasons}` : ''}`,
    actions: [{ label: 'Approve', path: (i) => `/social/moderation/${i.id}/approve` }, { label: 'Reject', path: (i) => `/social/moderation/${i.id}/reject` }, { label: 'Remove', path: (i) => `/social/moderation/${i.id}/remove` }] },
  { title: 'Marketplace sellers', path: '/market/review', pick: (d) => d.sellers, line: (i) => `${i.legalName} wants to sell`,
    actions: [{ label: 'Verify', path: (i) => `/market/review/sellers/${i.userId}`, body: { ok: true } }, { label: 'Reject', path: (i) => `/market/review/sellers/${i.userId}`, body: { ok: false } }] },
  { title: 'Marketplace listings and agents', path: '/market/review', pick: (d) => d.listings, line: (i) => `${i.kind === 'agent' ? '🤖 Agent' : 'Item'}: ${i.title} by ${i.seller}. ${i.description}\n${Object.entries(i.files).map(([n, t]) => `--- ${n}\n${String(t).slice(0, 600)}`).join('\n')}`,
    actions: [{ label: 'Approve', path: (i) => `/market/review/listings/${i.id}/approve` }, { label: 'Reject', path: (i) => `/market/review/listings/${i.id}/reject`, body: { note: 'Did not meet the rules' } }] },
  { title: 'Club leaders', path: '/clubs/review/leaders', pick: (d) => d.leaders, line: (i) => `${i.name}: ${i.statement}`,
    actions: [{ label: 'Vet', path: (i) => `/clubs/review/leaders/${i.userId}`, body: { ok: true } }, { label: 'Reject', path: (i) => `/clubs/review/leaders/${i.userId}`, body: { ok: false } }] },
  { title: 'Clubs waiting to open', path: '/clubs/review/clubs', pick: (d) => d.clubs, line: (i) => `${i.name} (${i.band}), ${i.leaders} leader(s) accepted. ${i.blurb}`,
    actions: [{ label: 'Open the club', path: (i) => `/clubs/review/clubs/${i.id}`, body: { to: 'active' } }, { label: 'Suspend', path: (i) => `/clubs/review/clubs/${i.id}`, body: { to: 'suspended' } }] },
  { title: 'Venture mentors', path: '/ventures/review', pick: (d) => d.mentors, line: (i) => `${i.name}: ${i.expertise}. Conflicts: ${i.conflicts}`,
    actions: [{ label: 'Vet', path: (i) => `/ventures/review/${i.userId}`, body: { ok: true } }, { label: 'Reject', path: (i) => `/ventures/review/${i.userId}`, body: { ok: false } }] },
  { title: 'Investors', path: '/investors/review', pick: (d) => d.investors, line: (i) => `${i.name} of ${i.firm}. Focus: ${i.focus}. Evidence: ${i.evidence}. Conflicts: ${i.conflicts}`,
    actions: [{ label: 'Vet', path: (i) => `/investors/review/${i.userId}`, body: { ok: true } }, { label: 'Reject', path: (i) => `/investors/review/${i.userId}`, body: { ok: false } }] },
  { title: 'Recruiters', path: '/talent/review', pick: (d) => d.recruiters, line: (i) => `${i.name} at ${i.company}: ${i.purpose}`,
    actions: [{ label: 'Verify', path: (i) => `/talent/review/${i.userId}`, body: { ok: true } }, { label: 'Reject', path: (i) => `/talent/review/${i.userId}`, body: { ok: false } }] },
];

function Reviews() {
  const [data, setData] = useState<Record<number, any[] | 'off' | 'denied'>>({});
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const out: Record<number, any[] | 'off' | 'denied'> = {};
    for (const [n, q] of QUEUES.entries()) {
      try { out[n] = q.pick(await api('GET', q.path)); } catch (e: any) { out[n] = e?.status === 404 ? 'off' : 'denied'; }
    }
    setData(out);
  }, []);
  useEffect(() => { void load(); }, [load]);
  return (
    <div data-testid="reviews">
      <Msg error={error} />
      {QUEUES.map((q, n) => {
        const items = data[n];
        if (items === 'off') return null; // that branch is switched off
        return (
          <section className="card" key={q.title}>
            <h3>{q.title}</h3>
            {items === 'denied' && <p><small>This queue is for the safeguarding lead.</small></p>}
            {Array.isArray(items) && items.length === 0 && <p>Nothing waiting.</p>}
            {Array.isArray(items) && items.map((i, k) => (
              <div key={k} className="card">
                <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 8px' }}>{q.line(i)}</p>
                <div className="row" style={{ gap: 8 }}>
                  {q.actions.map((a) => <button key={a.label} className="small" onClick={async () => { try { await api('POST', a.path(i), a.body); await load(); } catch (e) { setError(errText(e)); } }}>{a.label}</button>)}
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function Roster() {
  const [staff, setStaff] = useState<any[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('moderator');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const load = useCallback(async () => { try { setStaff((await api('GET', '/staff/roster')).staff); } catch (e) { setError(errText(e)); } }, []);
  useEffect(() => { void load(); }, [load]);
  return (
    <section className="card" data-testid="roster">
      <h3>Named moderators and safeguarding lead</h3>
      <p>Appoint real, adult people you know and trust. They must have registered an account first. Ask each of them to turn on two-step sign-in under Settings. Only appoint people who have agreed to the <a href="/community-rules">community rules</a> and the moderator guide.</p>
      <Msg error={error} ok={ok} />
      <ul>{staff.map((s) => (
        <li key={`${s.userId}${s.role}`}>{s.name} ({s.email}) · <b>{s.role.replace('_', ' ')}</b> · two-step {s.mfaEnabled ? 'on' : 'OFF'}{' '}
          <button className="ghost small" onClick={async () => { try { await api('DELETE', `/staff/roster/${s.userId}/${s.role}`); await load(); } catch (e) { setError(errText(e)); } }}>Remove</button></li>
      ))}</ul>
      {staff.length === 0 && <p>No one is appointed yet. Until you do, only you (the platform admin) can moderate and decide.</p>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input type="email" placeholder="their account email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="staff-email" />
        <select value={role} onChange={(e) => setRole(e.target.value)} data-testid="staff-role"><option value="moderator">Moderator</option><option value="safeguarding_lead">Safeguarding lead</option></select>
        <button disabled={!email.includes('@')} onClick={async () => { try { await api('POST', '/staff/roster', { email: email.trim(), role }); setEmail(''); setOk('Appointed.'); setError(''); await load(); } catch (e) { setError(errText(e)); } }} data-testid="staff-appoint">Appoint</button>
      </div>
    </section>
  );
}
