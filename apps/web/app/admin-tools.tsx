'use client';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { API_URL, getAccessToken } from '../lib/session';
import { Notice, Section } from './shell';

const when = (s?: string | null) => (s ? new Date(s).toLocaleString() : 'never');
const ROLES = ['', 'parent', 'student', 'teacher', 'school_admin', 'platform_admin'];

interface UserRow { id: string; role: string; email: string | null; username: string | null; displayName: string; ageBand: string | null; status: string; lastLoginAt: string | null; createdAt: string; lockedUntil: string | null; hasAccess: boolean }
interface Profile extends UserRow { failedLogins: number; parents: { id: string; displayName: string }[]; children: { id: string; displayName: string; username: string | null; status: string }[]; subscription: { planId: string; currentPeriodEnd: string; active: boolean } | null; mfaEnabled: boolean; activeSessions: number; recentActivity: { at: string; action: string; meta: Record<string, unknown> }[] }

/** Find any person, see who they are linked to, pause or restore them, end their sessions, unlock them, and give or take back free access. */
export function UserDirectory() {
  const [q, setQ] = useState(''); const [role, setRole] = useState(''); const [status, setStatus] = useState('');
  const [data, setData] = useState<{ total: number; users: UserRow[] } | null>(null); const [open, setOpen] = useState<Profile | null>(null);
  const [error, setError] = useState(''); const [ok, setOk] = useState(''); const [reason, setReason] = useState(''); const [days, setDays] = useState(30);
  const load = useCallback(async () => {
    const p = new URLSearchParams(); if (q.trim()) p.set('q', q.trim()); if (role) p.set('role', role); if (status) p.set('status', status);
    try { setData(await api('GET', `/admin/users?${p}`)); } catch (e) { setError((e as Error).message); }
  }, [q, role, status]);
  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);
  async function show(id: string, keepNotice = false) { if (!keepNotice) { setError(''); setOk(''); } setReason(''); try { setOpen(await api('GET', `/admin/users/${id}`)); } catch (e) { setError((e as Error).message); } }
  async function act(path: string, body: unknown, done: string) {
    setError(''); setOk('');
    try { await api('POST', `/admin/users/${open!.id}/${path}`, body); setOk(done); await show(open!.id, true); await load(); } catch (e) { setError((e as Error).message); }
  }
  const needReason = reason.trim().length < 3;
  return (
    <Section title="👥 People">
      <p style={{ marginTop: 0 }}>Search every account. Pausing someone signs them out and stops new sign-ins. Admin accounts cannot be changed here.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <label>Search<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="name, email or username" data-testid="user-search" /></label>
        <label>Role<select value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.map((r) => <option key={r} value={r}>{r || 'Everyone'}</option>)}</select></label>
        <label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any</option><option value="active">Active</option><option value="disabled">Paused</option></select></label>
      </div>
      <Notice error={error} ok={ok} />
      {data && <p><small>{data.total} found{data.total > data.users.length ? `, showing the newest ${data.users.length}` : ''}</small></p>}
      <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
        {data?.users.map((u) => (
          <Fragment key={u.id}>
            <li className="panel-soft row between" data-testid={`user-${u.id}`}>
              <span style={{ flex: 1, minWidth: 200 }}><strong>{u.displayName}</strong> <span className="chip">{u.role === 'student' && u.ageBand === 'adult' ? 'adult learner' : u.role}</span>{u.status === 'disabled' && <span className="chip warn">paused</span>}{u.hasAccess && <span className="chip">has access</span>}<br /><small>{u.email ?? u.username} · last sign-in {when(u.lastLoginAt)}</small></span>
              <button className="ghost" onClick={() => (open?.id === u.id ? setOpen(null) : show(u.id))}>{open?.id === u.id ? 'Close' : 'Open'}</button>
            </li>
            {open?.id === u.id && (
              <li className="panel" data-testid="user-profile">
                <p><small>Joined {when(open.createdAt)} · sign-in codes {open.mfaEnabled ? 'on' : 'off'} · {open.activeSessions} signed-in device(s){open.failedLogins ? ` · ${open.failedLogins} failed tries` : ''}{open.lockedUntil && new Date(open.lockedUntil) > new Date() ? ` · locked until ${when(open.lockedUntil)}` : ''}</small></p>
                {!!open.parents.length && <p>Parent: {open.parents.map((p) => p.displayName).join(', ')}</p>}
                {!!open.children.length && <p>Children: {open.children.map((c) => `${c.displayName}${c.status === 'disabled' ? ' (paused)' : ''}`).join(', ')}</p>}
                <p>Subscription: {open.subscription ? `${open.subscription.planId}, ${open.subscription.active ? 'until' : 'ended'} ${when(open.subscription.currentPeriodEnd)}` : 'none'}</p>
                {open.role !== 'platform_admin' && (
                  <div className="stack">
                    <label>Reason (kept in the audit log)<input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} data-testid="user-reason" /></label>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      {open.status === 'active'
                        ? <button disabled={needReason} onClick={() => act('disable', { reason }, 'Account paused and signed out.')}>Pause account</button>
                        : <button onClick={() => act('enable', undefined, 'Account restored.')}>Restore account</button>}
                      <button className="ghost" onClick={() => act('signout', undefined, 'Signed out everywhere.')}>Sign out everywhere</button>
                      <button className="ghost" onClick={() => act('unlock', undefined, 'Unlocked.')}>Unlock</button>
                    </div>
                    {(open.role === 'parent' || (open.role === 'student' && open.ageBand === 'adult')) && (
                      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
                        <label>Free days<input type="number" min={1} max={366} value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 90 }} /></label>
                        <button disabled={needReason} onClick={() => act('grant-access', { days, reason }, `Gave ${days} days of free access.`)}>Give free access</button>
                        {open.subscription?.planId === 'complimentary' && open.subscription.active && <button className="ghost" disabled={needReason} onClick={() => act('revoke-access', { reason }, 'Free access ended.')}>End free access</button>}
                      </div>
                    )}
                  </div>
                )}
                {!!open.recentActivity.length && <details><summary>Recent activity</summary><ul>{open.recentActivity.map((a, i) => <li key={i}><small>{when(a.at)} · {a.action}</small></li>)}</ul></details>}
              </li>
            )}
          </Fragment>
        ))}
      </ul>
    </Section>
  );
}

interface AuditEntry { id: string; at: string; actorName: string | null; actorId: string | null; action: string; entity: string | null; entityId: string | null; ip: string | null; meta: Record<string, unknown> }

/** Who did what, and when. Filter it and download it. */
export function AuditViewer() {
  const [action, setAction] = useState(''); const [actor, setActor] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [data, setData] = useState<{ total: number; entries: AuditEntry[] } | null>(null); const [error, setError] = useState(''); const [page, setPage] = useState(0);
  const qs = useCallback(() => { const p = new URLSearchParams(); if (action.trim()) p.set('action', action.trim()); if (actor.trim()) p.set('actor', actor.trim()); if (from) p.set('from', new Date(from).toISOString()); if (to) p.set('to', new Date(to + 'T23:59:59').toISOString()); return p; }, [action, actor, from, to]);
  useEffect(() => { setPage(0); }, [action, actor, from, to]);
  useEffect(() => { const t = setTimeout(async () => { const p = qs(); p.set('limit', '25'); p.set('offset', String(page * 25)); try { setData(await api('GET', `/admin/audit?${p}`)); setError(''); } catch (e) { setError((e as Error).message); } }, 250); return () => clearTimeout(t); }, [qs, page]);
  async function download() {
    try {
      const r = await fetch(`${API_URL}/admin/audit.csv?${qs()}`, { headers: { authorization: `Bearer ${await getAccessToken()}` } });
      if (!r.ok) throw new Error('Could not download the audit log');
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'desloop-audit.csv'; a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <Section title="🧾 Audit log">
      <p style={{ marginTop: 0 }}>A permanent record of sensitive actions. It cannot be edited or deleted. Downloading it is recorded too.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <label>Action contains<input value={action} onChange={(e) => setAction(e.target.value)} placeholder="e.g. admin.user" data-testid="audit-action" /></label>
        <label>Person id<input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="user id" /></label>
        <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="ghost" onClick={download}>Download CSV</button>
      </div>
      <Notice error={error} />
      {data && <p><small>{data.total} entries</small></p>}
      <div style={{ overflowX: 'auto' }}>
        <table data-testid="audit-table"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>About</th></tr></thead>
          <tbody>{data?.entries.map((e) => <tr key={e.id}><td>{when(e.at)}</td><td>{e.actorName ?? e.actorId?.slice(0, 8) ?? 'system'}</td><td>{e.action}</td><td>{[e.entity, e.entityId?.slice(0, 8)].filter(Boolean).join(' ')}</td></tr>)}</tbody></table>
      </div>
      <div className="row" style={{ gap: 8, marginTop: 8 }}>
        <button className="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</button>
        <button className="ghost" disabled={!data || (page + 1) * 25 >= data.total} onClick={() => setPage(page + 1)}>Older</button>
      </div>
    </Section>
  );
}

interface Ann { id: string; title: string; body: string; level: string; audience: string; startsAt: string; endsAt: string | null; active: boolean; live: boolean }
const AUD: [string, string][] = [['all', 'Everyone'], ['parents', 'Parents'], ['children', 'Children'], ['adults', 'Adult learners'], ['teachers', 'Teachers'], ['school_admins', 'School admins']];

/** Banners that show at the top of the app, such as a maintenance notice or news. Optionally also sent to each person's notifications. */
export function Announcements() {
  const [list, setList] = useState<Ann[]>([]); const [error, setError] = useState(''); const [ok, setOk] = useState('');
  const [f, setF] = useState({ title: '', body: '', level: 'info', audience: 'all', endsAt: '', notify: false });
  const load = useCallback(async () => { try { setList(await api('GET', '/admin/announcements')); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function post() {
    setError(''); setOk('');
    try {
      const r = await api<{ notified: number }>('POST', '/admin/announcements', { title: f.title, body: f.body, level: f.level, audience: f.audience, ...(f.endsAt ? { endsAt: new Date(f.endsAt).toISOString() } : {}), notify: f.notify });
      setOk(`Posted${f.notify ? ` and sent to ${r.notified} people` : ''}.`); setF({ ...f, title: '', body: '' }); await load();
    } catch (e) { setError((e as Error).message); }
  }
  async function toggle(a: Ann) { try { await api('PUT', `/admin/announcements/${a.id}`, { active: !a.active }); await load(); } catch (e) { setError((e as Error).message); } }
  return (
    <Section title="📣 Announcements and maintenance notices">
      <div className="stack">
        <label>Title<input value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="ann-title" /></label>
        <label>Details (optional)<textarea value={f.body} maxLength={500} rows={2} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
          <label>Type<select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}><option value="info">News</option><option value="success">Good news</option><option value="warning">Warning</option><option value="maintenance">Maintenance</option></select></label>
          <label>For<select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>{AUD.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Ends (optional)<input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></label>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.notify} onChange={(e) => setF({ ...f, notify: e.target.checked })} /> Also send to notifications</label>
        </div>
        <button onClick={post} disabled={f.title.trim().length < 3} data-testid="ann-post">Post it</button>
      </div>
      <Notice error={error} ok={ok} />
      <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
        {list.map((a) => (
          <li key={a.id} className="panel-soft row between"><span style={{ flex: 1, minWidth: 200 }}><strong>{a.title}</strong> <span className="chip">{a.level}</span> <span className="chip">{AUD.find(([k]) => k === a.audience)?.[1]}</span>{a.live ? <span className="chip">showing now</span> : <span className="chip warn">not showing</span>}<br /><small>{a.body}</small></span>
            <button className="ghost" onClick={() => toggle(a)}>{a.active ? 'Turn off' : 'Turn on'}</button></li>
        ))}
      </ul>
    </Section>
  );
}

interface Health { checkedAt: string; uptimeSeconds: number; node: string; database: { ok: boolean; pingMs: number; sizeMb: number }; ai: { configured: boolean; reachable: boolean | null; ms: number | null }; load: { inflight: number; shed: number; lagMs: number; draining: boolean }; attention: Record<string, number>; sessions: number }
const ATTN: Record<string, string> = { openSafeguarding: 'Open safeguarding cases', draftsInReview: 'Lessons waiting for review', newWaitlist: 'New waitlist sign-ups', lockedAccounts: 'Locked accounts', disabledAccounts: 'Paused accounts', failedLogins24h: 'Failed sign-ins in 24 hours' };

/** Is the platform well, and what needs a person today. */
export function PlatformHealth() {
  const [h, setH] = useState<Health | null>(null); const [error, setError] = useState('');
  const load = useCallback(async () => { try { setH(await api('GET', '/admin/health')); setError(''); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 30000); return () => clearInterval(t); }, [load]);
  const dot = (good: boolean | null) => (good === null ? '⚪' : good ? '🟢' : '🔴');
  return (
    <Section title="🩺 Platform health">
      <Notice error={error} />
      {h && (
        <div data-testid="health">
          <p className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <span>{dot(h.database.ok)} Database {h.database.pingMs} ms, {h.database.sizeMb} MB</span>
            <span>{dot(h.ai.configured ? h.ai.reachable : null)} AI service {h.ai.configured ? (h.ai.reachable ? `${h.ai.ms} ms` : 'not reachable') : 'not set up'}</span>
            <span>{dot(!h.load.draining && h.load.shed === 0)} Load: {h.load.inflight} in flight, {h.load.shed} turned away since start</span>
            <span>⏱ Up {Math.floor(h.uptimeSeconds / 3600)}h {Math.floor((h.uptimeSeconds % 3600) / 60)}m</span>
            <span>🔐 {h.sessions} sessions</span>
          </p>
          <h3>Needs attention</h3>
          <ul>{Object.entries(ATTN).map(([k, l]) => <li key={k}>{l}: <strong>{h.attention[k] ?? 0}</strong></li>)}</ul>
          <button className="ghost" onClick={load}>Refresh</button>
        </div>
      )}
    </Section>
  );
}

interface Aud { key: string; label: string; count: number }
interface Camp { id: string; subject: string; audience: string; status: string; recipients: number; sentAt: string | null }

/** Email campaigns: write it, look at the preview, send yourself a test, then send it to the waitlist or to people who opted in. Every email has a one-click unsubscribe. */
export function Campaigns() {
  const [auds, setAuds] = useState<Aud[]>([]); const [list, setList] = useState<Camp[]>([]);
  const [f, setF] = useState({ subject: '', body: 'Hello {{name}},\n\n', audience: 'waitlist' });
  const [id, setId] = useState<string | null>(null); const [preview, setPreview] = useState<{ recipients: number; text: string; tooMany: boolean } | null>(null);
  const [error, setError] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setAuds(await api('GET', '/admin/campaigns/audiences')); setList(await api('GET', '/admin/campaigns')); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); setOk(''); try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const save = async () => { if (id) { await api('PUT', `/admin/campaigns/${id}`, f); return id; } const r = await api<{ id: string }>('POST', '/admin/campaigns', f); setId(r.id); return r.id; };
  const doPreview = () => run(async () => { const cid = await save(); setPreview(await api('POST', `/admin/campaigns/${cid}/preview`)); });
  const doTest = () => run(async () => { const cid = await save(); const r = await api<{ sentTo: string }>('POST', `/admin/campaigns/${cid}/test`); setOk(`Test sent to ${r.sentTo}.`); });
  const doSend = () => run(async () => {
    const cid = await save(); const p = await api<{ recipients: number }>('POST', `/admin/campaigns/${cid}/preview`);
    if (!window.confirm(`Send this email to ${p.recipients} people? This cannot be undone.`)) return;
    const r = await api<{ queued: number }>('POST', `/admin/campaigns/${cid}/send`); setOk(`Queued for ${r.queued} people. They go out over the next minutes.`); setId(null); setPreview(null); setF({ subject: '', body: 'Hello {{name}},\n\n', audience: f.audience }); await load();
  });
  return (
    <Section title="✉️ Email campaigns">
      <p style={{ marginTop: 0 }}>Write once, send to the waitlist or to people who opted in to news. Use {'{{name}}'} for their first name. Every email carries a one-click unsubscribe, and children never get one.</p>
      <div className="stack">
        <label>To<select value={f.audience} onChange={(e) => { setF({ ...f, audience: e.target.value }); setPreview(null); }} data-testid="camp-audience">{auds.map((a) => <option key={a.key} value={a.key}>{a.label} ({a.count})</option>)}</select></label>
        <label>Subject<input value={f.subject} maxLength={150} onChange={(e) => setF({ ...f, subject: e.target.value })} data-testid="camp-subject" /></label>
        <label>Message<textarea rows={8} value={f.body} maxLength={8000} onChange={(e) => setF({ ...f, body: e.target.value })} data-testid="camp-body" /></label>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="ghost" disabled={busy || f.subject.trim().length < 3 || f.body.trim().length < 10} onClick={doPreview}>Preview</button>
          <button className="ghost" disabled={busy || f.subject.trim().length < 3 || f.body.trim().length < 10} onClick={doTest}>Send me a test</button>
          <button disabled={busy || f.subject.trim().length < 3 || f.body.trim().length < 10} onClick={doSend} data-testid="camp-send">Send to everyone in this list</button>
        </div>
      </div>
      <Notice error={error} ok={ok} />
      {preview && <div className="panel-soft" data-testid="camp-preview"><p><strong>{preview.recipients} people</strong> will get this{preview.tooMany ? '. That is too many for one send, pick a smaller list.' : '.'}</p><pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{preview.text}</pre></div>}
      <h3>Sent and drafts</h3>
      <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
        {list.map((c) => <li key={c.id} className="panel-soft"><strong>{c.subject}</strong> <span className="chip">{c.status}</span><br /><small>{auds.find((a) => a.key === c.audience)?.label ?? c.audience}{c.status === 'sent' ? ` · ${c.recipients} people · ${when(c.sentAt)}` : ''}</small></li>)}
      </ul>
    </Section>
  );
}

interface AiReport {
  limits: { childDaily: number; adultDaily: number; globalDaily: number; usdPerCall: number; killSwitch: boolean };
  today: { calls: number; users: number; estimatedUsd: number; percentOfGlobal: number }; month: { calls: number; estimatedUsd: number };
  byDay: { day: string; calls: number; users: number; estimatedUsd: number }[]; byFeature: { feature: string; calls: number }[]; topUsers: { id: string; name: string; role: string; calls: number }[];
}

/** How much the AI helpers are used and what that costs, with daily limits and one switch to stop them all. */
export function AiUsage() {
  const [r, setR] = useState<AiReport | null>(null); const [f, setF] = useState<AiReport['limits'] | null>(null);
  const [error, setError] = useState(''); const [ok, setOk] = useState('');
  const load = useCallback(async () => { try { const x = await api<AiReport>('GET', '/admin/ai/usage?days=14'); setR(x); setF(x.limits); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  const save = async (next: AiReport['limits']) => { setError(''); setOk(''); try { await api('PUT', '/admin/ai/limits', next); setOk(next.killSwitch ? 'AI helpers are stopped for everyone.' : 'Saved.'); await load(); } catch (e) { setError((e as Error).message); } };
  const num = (k: 'childDaily' | 'adultDaily' | 'globalDaily', label: string) => (
    <label>{label}<input type="number" min={0} value={f?.[k] ?? 0} onChange={(e) => f && setF({ ...f, [k]: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })} data-testid={`ai-${k}`} /></label>
  );
  const max = Math.max(1, ...(r?.byDay.map((d) => d.calls) ?? [1]));
  return (
    <Section title="🤖 AI usage and cost limits">
      <Notice error={error} ok={ok} />
      {r && f && (
        <>
          {r.limits.killSwitch && <p role="alert" className="msg error">All AI helpers are stopped right now.</p>}
          <p style={{ marginTop: 0 }} data-testid="ai-today"><strong>{r.today.calls}</strong> questions today from {r.today.users} people, about <strong>${r.today.estimatedUsd.toFixed(2)}</strong> ({r.today.percentOfGlobal}% of the daily cap). This month: {r.month.calls} questions, about ${r.month.estimatedUsd.toFixed(2)}. Cost is an estimate: questions times the price per question below.</p>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            {num('childDaily', 'Questions per child per day')}{num('adultDaily', 'Questions per adult per day')}{num('globalDaily', 'Everyone together per day')}
            <label>Estimated $ per question<input type="number" min={0} step={0.001} value={f.usdPerCall} onChange={(e) => setF({ ...f, usdPerCall: Math.max(0, Number(e.target.value) || 0) })} /></label>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button onClick={() => void save(f)} data-testid="ai-save">Save limits</button>
            <button className="ghost" onClick={() => { if (r.limits.killSwitch || window.confirm('Stop every AI helper for everyone now?')) void save({ ...f, killSwitch: !r.limits.killSwitch }); }} data-testid="ai-kill">{r.limits.killSwitch ? 'Turn AI helpers back on' : 'Stop all AI helpers'}</button>
          </div>
          <h3>Last 14 days</h3>
          {r.byDay.length === 0 ? <p>No questions yet.</p> : (
            <table><thead><tr><th>Day</th><th>Questions</th><th /><th>People</th><th>About</th></tr></thead><tbody>
              {r.byDay.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.calls}</td><td style={{ width: '40%' }}><div style={{ background: 'var(--accent, #4f46e5)', height: 8, borderRadius: 4, width: `${Math.max(2, (d.calls / max) * 100)}%` }} /></td><td>{d.users}</td><td>${d.estimatedUsd.toFixed(2)}</td></tr>)}
            </tbody></table>
          )}
          {r.byFeature.length > 0 && <p>Today by helper: {r.byFeature.map((x) => `${x.feature} ${x.calls}`).join(', ')}.</p>}
          {r.topUsers.length > 0 && <p>Most active today: {r.topUsers.map((u) => `${u.name} (${u.role}) ${u.calls}`).join(', ')}.</p>}
        </>
      )}
    </Section>
  );
}

interface DelReq { id: string; status: string; reason: string | null; requestedAt: string; scheduledFor: string | null; decisionNote: string | null; person: { name: string; email: string | null; role: string } }

/** People who asked for their account to be erased. Approve with a waiting time (they can still cancel), or say why not. */
export function DeletionQueue() {
  const [rows, setRows] = useState<DelReq[]>([]); const [error, setError] = useState(''); const [ok, setOk] = useState('');
  const [grace, setGrace] = useState(7); const [note, setNote] = useState<Record<string, string>>({});
  const load = useCallback(async () => { try { setRows(await api('GET', '/admin/deletion-requests')); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  const act = async (id: string, kind: 'approve' | 'reject') => {
    setError(''); setOk('');
    try {
      if (kind === 'approve') { if (grace === 0 && !window.confirm('Erase this account right now? This cannot be undone.')) return; await api('POST', `/admin/deletion-requests/${id}/approve`, { graceDays: grace }); setOk(grace === 0 ? 'Account erased.' : `Approved. It will be erased in ${grace} days unless the person cancels.`); }
      else { await api('POST', `/admin/deletion-requests/${id}/reject`, { note: note[id] ?? '' }); setOk('Request declined. The person was emailed.'); }
      await load();
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <Section title="🗑️ Deletion requests">
      <Notice error={error} ok={ok} />
      {rows.length === 0 ? <p data-testid="del-empty">No requests waiting.</p> : (
        <>
          <label>Waiting time before erasing <select value={grace} onChange={(e) => setGrace(Number(e.target.value))}>{[0, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d === 0 ? 'Erase now' : `${d} days`}</option>)}</select></label>
          <ul className="stack">
            {rows.map((r) => (
              <li key={r.id} className="panel-soft" data-testid="del-row">
                <strong>{r.person.name}</strong> ({r.person.role}{r.person.email ? `, ${r.person.email}` : ''}) asked on {when(r.requestedAt)}.{r.reason ? ` Reason: “${r.reason}”` : ''}
                {r.status === 'approved' ? <p>Approved. Erases on {when(r.scheduledFor)}.</p> : (
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                    <button onClick={() => void act(r.id, 'approve')}>Approve</button>
                    <input placeholder="Reason, if declining" value={note[r.id] ?? ''} maxLength={500} onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} aria-label="Reason for declining" />
                    <button className="ghost" disabled={(note[r.id] ?? '').trim().length < 3} onClick={() => void act(r.id, 'reject')}>Decline</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

interface SchoolRow { id: string; name: string; status: 'pending' | 'approved' | 'suspended'; seatLimit: number | null; seatsUsed: number; classes: number; ownerName: string; ownerEmail: string | null; statusNote: string | null }

/** New schools wait here. Approve with a seat limit, change the seats later, or pause a school. */
export function SchoolApprovals() {
  const [rows, setRows] = useState<SchoolRow[]>([]); const [filter, setFilter] = useState('');
  const [error, setError] = useState(''); const [ok, setOk] = useState(''); const [seats, setSeats] = useState<Record<string, string>>({});
  const load = useCallback(async () => { try { setRows(await api('GET', `/admin/schools${filter ? `?status=${filter}` : ''}`)); } catch (e) { setError((e as Error).message); } }, [filter]);
  useEffect(() => { void load(); }, [load]);
  const limit = (id: string, cur: number | null) => { const v = seats[id]; if (v === undefined) return cur; return v.trim() === '' ? null : Math.max(0, Math.trunc(Number(v) || 0)); };
  const act = async (fn: () => Promise<unknown>, done: string) => { setError(''); setOk(''); try { await fn(); setOk(done); await load(); } catch (e) { setError((e as Error).message); } };
  return (
    <Section title="🏫 School approval and seats">
      <Notice error={error} ok={ok} />
      <label>Show <select value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="school-filter"><option value="">All schools</option><option value="pending">Waiting for approval</option><option value="approved">Approved</option><option value="suspended">Paused</option></select></label>
      {rows.length === 0 ? <p>No schools here.</p> : (
        <ul className="stack">
          {rows.map((s) => (
            <li key={s.id} className="panel-soft" data-testid="school-row">
              <strong>{s.name}</strong> <span className="chip">{s.status === 'pending' ? 'waiting' : s.status === 'approved' ? 'approved' : 'paused'}</span><br />
              <small>Run by {s.ownerName}{s.ownerEmail ? ` (${s.ownerEmail})` : ''}. {s.classes} classes, {s.seatsUsed} pupils{s.seatLimit != null ? ` of ${s.seatLimit} seats` : ', no seat limit'}.{s.statusNote ? ` Note: ${s.statusNote}` : ''}</small>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                <label>Seats (empty = no limit)<input type="number" min={0} value={seats[s.id] ?? (s.seatLimit ?? '')} onChange={(e) => setSeats({ ...seats, [s.id]: e.target.value })} style={{ width: 110 }} aria-label={`Seats for ${s.name}`} /></label>
                {s.status !== 'approved' && <button onClick={() => void act(() => api('POST', `/admin/schools/${s.id}/approve`, { seatLimit: limit(s.id, s.seatLimit) }), 'School approved. The owner was emailed.')} data-testid="school-approve">Approve</button>}
                {s.status === 'approved' && <button className="ghost" onClick={() => void act(() => api('PUT', `/admin/schools/${s.id}/seats`, { seatLimit: limit(s.id, s.seatLimit) }), 'Seats saved.')}>Save seats</button>}
                {s.status !== 'suspended' && <button className="ghost" onClick={() => { const r = window.prompt('Why are you pausing this school? (the owner will see it)'); if (r && r.trim().length >= 3) void act(() => api('POST', `/admin/schools/${s.id}/suspend`, { reason: r.trim() }), 'School paused.'); }}>Pause</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

interface PubLesson { id: string; title: string; track: string; publishedAt: string; versions: number }
interface LessonVersion { id: number; publishedAt: string; note: string | null; title: string; publishedBy: string | null; isCurrent: boolean }

/** Every published lesson keeps its earlier versions. Put an earlier one back if a change went wrong. */
export function LessonHistory() {
  const [lessons, setLessons] = useState<PubLesson[]>([]); const [open, setOpen] = useState<string | null>(null); const [vers, setVers] = useState<LessonVersion[]>([]);
  const [reason, setReason] = useState(''); const [error, setError] = useState(''); const [ok, setOk] = useState('');
  const load = useCallback(async () => { try { setLessons(await api('GET', '/studio/lessons')); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  const show = async (id: string) => { setError(''); setReason(''); try { setVers(await api('GET', `/studio/lessons/${encodeURIComponent(id)}/versions`)); setOpen(id); } catch (e) { setError((e as Error).message); } };
  const back = async (v: LessonVersion) => {
    if (!open || reason.trim().length < 3) return; setError(''); setOk('');
    try { setVers(await api('POST', `/studio/lessons/${encodeURIComponent(open)}/rollback`, { versionId: v.id, reason: reason.trim() })); setReason(''); setOk('Earlier version is live again.'); await load(); } catch (e) { setError((e as Error).message); }
  };
  return (
    <Section title="⏪ Lesson history and rollback">
      <Notice error={error} ok={ok} />
      {lessons.length === 0 ? <p>No lessons have been published yet.</p> : (
        <ul className="stack">
          {lessons.map((l) => (
            <li key={l.id} className="panel-soft" data-testid="hist-row">
              <strong>{l.title}</strong> <small>({l.track}, {l.versions} version{l.versions === 1 ? '' : 's'}, live since {when(l.publishedAt)})</small>{' '}
              <button className="ghost small" onClick={() => void (open === l.id ? setOpen(null) : show(l.id))}>{open === l.id ? 'Hide' : 'History'}</button>
              {open === l.id && (
                <div style={{ marginTop: 8 }}>
                  <label>Why put an earlier version back?<input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} data-testid="hist-reason" /></label>
                  <ul>
                    {vers.map((v) => (
                      <li key={v.id}>{when(v.publishedAt)} by {v.publishedBy ?? 'unknown'}: {v.title}{v.note ? ` (${v.note})` : ''}{' '}
                        {v.isCurrent ? <strong>live now</strong> : <button className="ghost small" disabled={reason.trim().length < 3} onClick={() => void back(v)}>Put this one live</button>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

interface WPlay { what: string; why: string[]; fix: string[]; where: string }
interface WFinding { key: string; area: string; severity: 'critical' | 'warning' | 'info'; title: string; evidence: Record<string, unknown>; status: 'open' | 'snoozed'; lastSeen: string; firstSeen: string; occurrences: number; snoozedUntil: string | null; explanation: { text?: string } | null; playbook: WPlay }
interface WOverview { status: 'ok' | 'warning' | 'critical'; critical: number; warning: number; info: number; lastRun: string | null; settings: { emailAlerts: boolean }; aiConfigured: boolean; findings: WFinding[]; recentlyFixed: { key: string; title: string; resolvedAt: string }[] }

const SEV: Record<string, string> = { critical: '🔴 Needs action now', warning: '🟠 Should be fixed soon', info: '🔵 Good to know' };

/** AI Watch: looks over the whole app every few minutes, says what is wrong and how to fix it. It only advises; it never changes anything. */
export function Watch() {
  const [o, setO] = useState<WOverview | null>(null); const [error, setError] = useState(''); const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(''); const [q, setQ] = useState(''); const [answer, setAnswer] = useState('');
  const load = useCallback(async () => { try { const x = await api<WOverview>('GET', '/admin/watch'); setO(x); setError(''); window.dispatchEvent(new CustomEvent('watch-count', { detail: x.critical + x.warning })); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 60000); return () => clearInterval(t); }, [load]);
  const act = async (label: string, fn: () => Promise<unknown>, done = '') => { setBusy(label); setError(''); setOk(''); try { await fn(); if (done) setOk(done); await load(); } catch (e) { setError((e as Error).message); await load(); } finally { setBusy(''); } };
  const k = (key: string) => encodeURIComponent(key);
  const headline = !o ? '' : o.status === 'ok' ? '🟢 All clear. Nothing needs your attention.' : o.status === 'warning' ? `🟠 ${o.warning} thing${o.warning === 1 ? '' : 's'} to fix soon.` : `🔴 ${o.critical} problem${o.critical === 1 ? " needs" : "s need"} action now.`;
  return (
    <Section title="🛰 AI Watch">
      <Notice error={error} ok={ok} />
      {o && (
        <div data-testid="watch">
          <p style={{ marginTop: 0 }}><strong data-testid="watch-status">{headline}</strong><br />
            <small>Checked {when(o.lastRun)}. It looks again every 5 minutes. It only tells you what is wrong and how to fix it. It never changes anything itself.</small></p>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button onClick={() => void act('run', () => api('POST', '/admin/watch/run'), 'Checked just now.')} disabled={!!busy} data-testid="watch-run">{busy === 'run' ? 'Checking…' : 'Check now'}</button>
            <label className="row" style={{ gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={o.settings.emailAlerts} onChange={(e) => void act('set', () => api('PUT', '/admin/watch/settings', { emailAlerts: e.target.checked }))} data-testid="watch-email" />
              Email the admins when something critical appears
            </label>
          </div>
          {o.findings.length === 0 && <p>Nothing open.</p>}
          {o.findings.map((f) => (
            <details key={f.key} className="card" open={f.severity === 'critical' && f.status === 'open'} style={{ margin: '12px 0', padding: 12 }} data-testid={`watch-finding-${f.key}`}>
              <summary><strong>{f.title}</strong> <small>{SEV[f.severity]} · {f.area}{f.occurrences > 1 ? ` · seen ${f.occurrences} times` : ''}{f.status === 'snoozed' ? ` · snoozed until ${when(f.snoozedUntil)}` : ''}</small></summary>
              <p><strong>What is happening.</strong> {f.playbook.what}</p>
              {f.playbook.why.length > 0 && (<><strong>Likely reasons</strong><ul>{f.playbook.why.map((w, i) => <li key={i}>{w}</li>)}</ul></>)}
              <strong>How to fix it</strong>
              <ol>{f.playbook.fix.map((s, i) => <li key={i}>{s}</li>)}</ol>
              {f.playbook.where && <p><small>Where: {f.playbook.where}</small></p>}
              {f.explanation?.text && <div className="card" style={{ padding: 10 }} data-testid="watch-explanation"><strong>AI's view</strong><p style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{f.explanation.text}</p></div>}
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {o.aiConfigured && <button className="ghost" disabled={!!busy} onClick={() => void act(`x${f.key}`, () => api('POST', `/admin/watch/findings/${k(f.key)}/explain`))}>{busy === `x${f.key}` ? 'Thinking…' : f.explanation ? 'Explain again with AI' : 'Explain with AI'}</button>}
                {f.status === 'open'
                  ? <button className="ghost" disabled={!!busy} onClick={() => void act('s', () => api('POST', `/admin/watch/findings/${k(f.key)}/snooze`, { hours: 24 }), 'Hidden for 24 hours.')} data-testid="watch-snooze">Snooze 24 hours</button>
                  : <button className="ghost" disabled={!!busy} onClick={() => void act('r', () => api('POST', `/admin/watch/findings/${k(f.key)}/reopen`))}>Show again</button>}
              </div>
            </details>
          ))}
          {o.recentlyFixed.length > 0 && (<><h3>Recently fixed</h3><ul>{o.recentlyFixed.map((r) => <li key={r.key}>✅ {r.title} <small>({when(r.resolvedAt)})</small></li>)}</ul></>)}
          <h3>Ask the watcher</h3>
          {o.aiConfigured ? (
            <form onSubmit={(e) => { e.preventDefault(); void act('ask', async () => { const r = await api<{ text: string }>('POST', '/admin/watch/ask', { question: q }); setAnswer(r.text); }); }}>
              <label>Your question<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example: why are parents not getting emails?" maxLength={600} data-testid="watch-question" /></label>
              <button disabled={!!busy || q.trim().length < 3} data-testid="watch-ask">{busy === 'ask' ? 'Thinking…' : 'Ask'}</button>
              {answer && <p style={{ whiteSpace: 'pre-wrap' }} data-testid="watch-answer">{answer}</p>}
            </form>
          ) : <p>Connect the AI service to ask questions. The checks and fix steps above work without it.</p>}
        </div>
      )}
    </Section>
  );
}
