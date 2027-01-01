'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { loadTokens } from '../lib/session';
import type { Lesson } from '../lib/content';
import { Header, Notice, Section } from './shell';
import { RealLifeFacts } from './explain';
import { ReviewPanel } from './review-panel';
import { WaitlistAdmin } from './waitlist-admin';
import { AiUsage, Announcements, AuditViewer, Campaigns, DeletionQueue, LessonHistory, PlatformHealth, SchoolApprovals, UserDirectory, Watch } from './admin-tools';
import { CourseBuilder } from './course-builder';
import { BillingAndExports, ChiefOfStaff, ExamAdmin, DataCleanup, VideoScript } from './founder-tools';
import { clearModuleCache } from '../lib/modules';

interface Row { id: string; title: string; track: string; status: string; origin: string }
interface Mod { key: string; name: string; group: string; description: string; built: boolean; core?: boolean; enabled: boolean; phase: number }
interface Draft { id: string; status: string; origin: string; reviewNote: string | null; content: Lesson & { id: string; order: number } }

const TABS = [
  ['overview', 'Overview'], ['watch', 'AI Watch'], ['people', 'People'], ['schools', 'Schools and exams'], ['messages', 'Messages'],
  ['content', 'Lessons and AI'], ['founder', 'Money and founder'], ['audit', 'Audit log'],
] as const;
type TabKey = (typeof TABS)[number][0];

const STATUS: Record<string, string> = { draft: 'Draft', in_review: 'In review', approved: 'Published', rejected: 'Needs changes' };

/** The content studio. Nothing reaches a child until a person approves it here. */
export function StudioHome({ onSignOut }: { onSignOut: () => void }) {
  const [tab, setTab] = useState<TabKey>('overview');
  useEffect(() => { const h = window.location.hash.slice(1); if (TABS.some((t) => t[0] === h)) setTab(h as TabKey); }, []);
  const [alerts, setAlerts] = useState(0);
  useEffect(() => { const f = async () => { try { const r = await api<{ critical: number; warning: number }>('GET', '/admin/watch/summary'); setAlerts(r.critical + r.warning); } catch { /* badge only */ } }; void f(); const t = setInterval(() => void f(), 60000); const on = (e: Event) => setAlerts((e as CustomEvent<number>).detail); window.addEventListener('watch-count', on); return () => { clearInterval(t); window.removeEventListener('watch-count', on); }; }, []);
  const pick = (t: TabKey) => { setTab(t); window.history.replaceState(null, '', `#${t}`); window.scrollTo({ top: 0 }); };
  const [rows, setRows] = useState<Row[]>([]);
  const [mods, setMods] = useState<Mod[]>([]);
  const [open, setOpen] = useState<Draft | null>(null);
  const [json, setJson] = useState('');
  const [note, setNote] = useState('');
  const [track, setTrack] = useState('html');
  const [topic, setTopic] = useState('');
  const [age, setAge] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const fail = useCallback((e: unknown) => { if (e instanceof ApiError && e.status === 401) onSignOut(); else setError((e as Error).message); }, [onSignOut]);
  const load = useCallback(async () => { try { setRows(await api<Row[]>('GET', '/studio/drafts')); } catch (e) { fail(e); } }, [fail]);
  const loadMods = useCallback(async () => { try { setMods(await api<Mod[]>('GET', '/studio/modules')); } catch (e) { fail(e); } }, [fail]);
  useEffect(() => { void load(); void loadMods(); }, [load, loadMods]);
  async function toggle(m: Mod) {
    setError(''); setOk('');
    try { await api('PUT', `/studio/modules/${m.key}`, { enabled: !m.enabled }); clearModuleCache(); setOk(`${m.name} is now ${m.enabled ? 'off' : 'on'}. Other devices may need to reconnect and refresh to see the change.`); await loadMods(); } catch (e) { fail(e); }
  }

  function show(d: Draft) { setOpen(d); setJson(JSON.stringify(d.content, null, 2)); setNote(''); }
  async function run(fn: () => Promise<Draft | void>, done: string) {
    setBusy(true); setError(''); setOk('');
    try { const d = await fn(); if (d) show(d); setOk(done); await load(); } catch (e) { fail(e); } finally { setBusy(false); }
  }
  const generate = () => run(async () => api<Draft>('POST', '/studio/generate', { track, topic: topic.trim(), ageBand: age || undefined }), 'Draft created. Read it carefully before you submit it.');
  const openDraft = (id: string) => run(async () => api<Draft>('GET', `/studio/drafts/${id}`), '');
  const save = () => run(async () => { let content: unknown; try { content = JSON.parse(json); } catch { throw new Error('That is not valid JSON.'); } return api<Draft>('PUT', `/studio/drafts/${open!.id}`, { content }); }, 'Saved.');
  const act = (what: 'submit' | 'approve' | 'reject') => run(() => api<Draft>('POST', `/studio/drafts/${open!.id}/${what}`, what === 'reject' ? { note } : undefined), what === 'approve' ? 'Published. Learners get it the next time they are online.' : what === 'submit' ? 'Sent for review.' : 'Sent back for changes.');

  const editable = open && (open.status === 'draft' || open.status === 'rejected');
  return (
    <>
      <Header title="Content studio" name={loadTokens()?.displayName} onSignOut={onSignOut} />
      <Notice error={error} ok={ok} />
      <nav className="admin-menu" aria-label="Admin sections" data-testid="admin-menu">
        {TABS.map(([k, label]) => <button key={k} type="button" className={`admin-tab${tab === k ? ' on' : ''}`} aria-current={tab === k ? 'page' : undefined} onClick={() => pick(k)} data-testid={`admin-tab-${k}`}>{label}{k === 'watch' && alerts > 0 && <span className="admin-badge" data-testid="watch-badge">{alerts}</span>}</button>)}
      </nav>

      {tab === 'overview' && <Section title="🧩 Platform branches">
        <p style={{ marginTop: 0 }}>Switch a branch on to show it in the app, or off to hide it. Branches that are not built yet are listed so you can see the plan, but cannot be switched on.</p>
        {['Learning', 'People', 'Labs', 'Growth'].map((g) => (
          <div key={g}>
            <h3>{g}</h3>
            <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {mods.filter((m) => m.group === g).map((m) => (
                <li key={m.key} className="panel-soft row between" data-testid={`module-${m.key}`}>
                  <span style={{ flex: 1, minWidth: 200 }}>
                    <strong>{m.name}</strong>{' '}
                    {m.core && <span className="chip">Always on</span>}
                    {!m.built && <span className="chip warn">Not built yet · phase {m.phase}</span>}
                    <br /><small>{m.description}</small>
                  </span>
                  <button className={m.enabled ? '' : 'ghost'} onClick={() => toggle(m)} disabled={!m.built || m.core} aria-pressed={m.enabled}>
                    {m.enabled ? 'On' : 'Off'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Section>}

      {tab === 'overview' && <PlatformHealth />}
      {tab === 'watch' && <Watch />}
      {tab === 'people' && (<><UserDirectory /><DeletionQueue /><WaitlistAdmin /></>)}
      {tab === 'schools' && (<><SchoolApprovals /><ExamAdmin /></>)}
      {tab === 'messages' && (<><Announcements /><Campaigns /></>)}
      {tab === 'founder' && (<><ChiefOfStaff /><BillingAndExports /><DataCleanup /></>)}
      {tab === 'audit' && <AuditViewer />}
      {tab === 'content' && (<>
      <AiUsage />
      <VideoScript />
      <ReviewPanel />
      <LessonHistory />
      <CourseBuilder onOpenDraft={(id) => { void openDraft(id); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); }} />

      <Section title="✨ Draft a lesson with AI">
        <div className="stack">
          <label>Track
            <select value={track} onChange={(e) => setTrack(e.target.value)}>
              {['html', 'css', 'javascript', 'python'].map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label>Topic<input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Making links between pages" maxLength={200} /></label>
          <label>For
            <select value={age} onChange={(e) => setAge(e.target.value)}>
              <option value="">Everyone</option><option value="7-12">Ages 7 to 12</option><option value="13-17">Ages 13 to 17</option>
            </select>
          </label>
          <button onClick={generate} disabled={busy || topic.trim().length < 3}>{busy ? 'Working…' : 'Draft lesson'}</button>
          <small>The AI writes a first draft. You read it, fix it, and only then publish it.</small>
        </div>
      </Section>

      <Section title="Drafts">
        {rows.length === 0 && <p>No drafts yet.</p>}
        <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {rows.map((r) => (
            <li key={r.id} className="panel-soft row between">
              <span><strong>{r.title}</strong> <span className="chip">{r.track}</span> <span className={`chip ${r.status === 'approved' ? 'good' : 'warn'}`}>{STATUS[r.status] ?? r.status}</span> {r.origin === 'ai' && <span className="chip">AI</span>}</span>
              <button className="ghost small" onClick={() => openDraft(r.id)}>Open</button>
            </li>
          ))}
        </ul>
      </Section>

      {open && (
        <Section title={`Review: ${open.content.title}`}>
          <p><span className="chip">{STATUS[open.status]}</span> {open.reviewNote && <small>Note: {open.reviewNote}</small>}</p>
          <div className="reallife card" style={{ marginTop: 0 }}><RealLifeFacts lesson={open.content} /></div>
          <ol>
            {open.content.steps.map((s, i) => (
              <li key={i}><strong>{s.type}</strong>: {s.type === 'quiz' ? s.question : s.title}{'why' in s && <><br /><small>Why: {s.why}</small></>}</li>
            ))}
          </ol>
          <label>Lesson JSON
            <textarea className="code" rows={14} value={json} onChange={(e) => setJson(e.target.value)} readOnly={!editable} spellCheck={false} />
          </label>
          <div className="row" style={{ marginTop: 12 }}>
            {editable && <button className="ghost" onClick={save} disabled={busy}>Save changes</button>}
            {editable && <button onClick={() => act('submit')} disabled={busy}>Submit for review</button>}
            {open.status === 'in_review' && <button onClick={() => act('approve')} disabled={busy}>✅ Approve and publish</button>}
          </div>
          {open.status === 'in_review' && (
            <div className="stack" style={{ marginTop: 12 }}>
              <label>Reason for sending back<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
              <button className="danger" onClick={() => act('reject')} disabled={busy || note.trim().length < 3}>Send back for changes</button>
            </div>
          )}
        </Section>
      )}
      </>)}
    </>
  );
}
