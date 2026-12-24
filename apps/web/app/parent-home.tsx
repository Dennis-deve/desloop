'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { loadTokens } from '../lib/session';
import { Header, Notice, Section, inputStyle } from './shell';
import { BillingSection } from './billing-section';
import { MyClassroom } from './classroom';
import { ParentProjects } from './projects-panel';
import { GrowLinks, SocialConsent } from './review-panel';
import { useModules } from '../lib/modules';

interface Child {
  id: string; displayName: string; username: string; ageBand: string;
  progress: null | { lessonsCompleted: number; lessonsStarted: number; totalLessons: number; quizAttempts: number; quizAverage: number | null; projects: number; lastActive: string | null };
  classes: { classId: string; className: string; school: string }[];
}
interface Preview { className: string; schoolName: string; schoolVerified: boolean; teacherName: string }

export function ParentHome({ onSignOut }: { onSignOut: () => void }) {
  const mods = useModules();
  const [children, setChildren] = useState<Child[] | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(async () => {
    try { setChildren(await api<Child[]>('GET', '/parent/overview')); setError(''); }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) onSignOut();
      else setError((e as Error).message);
    }
  }, [onSignOut]);
  useEffect(() => { void load(); }, [load]);

  return (
    <>
      <Header title="Your children" name={loadTokens()?.displayName} onSignOut={onSignOut} />
      <Notice error={error} ok={ok} />
      {mods.has('billing') && <BillingSection setError={setError} />}
      {children === null && !error && <p>Loading…</p>}
      {children?.length === 0 && <p>You have not added a child yet. Add one below so they can sign in and learn.</p>}
      {children?.map((c) => <ChildCard key={c.id} child={c} schools={mods.has('schools')} onChanged={load} setOk={setOk} setError={setError} />)}
      <MyClassroom parent />
      {mods.has('integrations') && <ParentProjects />}
      <SocialConsent />
      <GrowLinks />
      <ClaimChild onAdded={async (m) => { setOk(m); await load(); }} setError={setError} />
      <AddChild onAdded={async (m) => { setOk(m); await load(); }} setError={setError} />
    </>
  );
}

function ChildCard({ child, schools, onChanged, setOk, setError }: { child: Child; schools: boolean; onChanged: () => Promise<void>; setOk: (s: string) => void; setError: (s: string) => void }) {
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const p = child.progress;

  async function lookUp() {
    setError(''); setOk('');
    try { setPreview(await api<Preview>('GET', `/classes-preview?code=${encodeURIComponent(code.trim())}`)); }
    catch (e) { setPreview(null); setError((e as Error).message); }
  }
  async function confirm() {
    try {
      const r = await api<{ className: string }>('POST', `/children/${child.id}/classes`, { code: code.trim() });
      setPreview(null); setCode(''); setOk(`${child.displayName} joined ${r.className}.`);
      await onChanged();
    } catch (e) { setError((e as Error).message); }
  }
  async function leave(classId: string, name: string) {
    if (!confirm_(`Remove ${child.displayName} from ${name}? The teacher will no longer see their progress.`)) return;
    try { await api('DELETE', `/children/${child.id}/classes/${classId}`); setOk(`${child.displayName} left ${name}.`); await onChanged(); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <section className="card" data-testid={`child-${child.username}`}>
      <h2 style={{ marginTop: 0 }}>{child.displayName} <small>({child.ageBand})</small></h2>
      <p style={{ margin: '4px 0' }}>Username: <strong>{child.username}</strong></p>
      {p ? (
        <ul style={{ paddingLeft: 18 }}>
          <li>Lessons completed: {p.lessonsCompleted} of {p.totalLessons}</li>
          <li>Lessons started: {p.lessonsStarted}</li>
          <li>Quiz tries: {p.quizAttempts}{p.quizAverage !== null ? `, average score ${p.quizAverage}%` : ''}</li>
          <li>Coding projects: {p.projects}</li>
          <li>Last active: {p.lastActive ? new Date(p.lastActive).toLocaleString() : 'not yet'}</li>
        </ul>
      ) : <p>Progress is hidden for this child.</p>}
      <p style={{ margin: '4px 0' }}><small>Progress shows after the child's device has synced.</small></p>

      {schools && (<>
      <h3>Classes</h3>
      {child.classes.length === 0 && <p>Not in a class.</p>}
      {child.classes.map((c) => (
        <p key={c.classId} style={{ margin: '4px 0' }}>{c.className} at {c.school} <button onClick={() => leave(c.classId, c.className)}>Remove</button></p>
      ))}
      <label>Class code from the teacher
        <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setPreview(null); }} maxLength={8} style={inputStyle} data-testid={`code-${child.username}`} />
      </label>
      <button onClick={lookUp} disabled={code.trim().length !== 8} style={{ marginTop: 8 }}>Look up class</button>
      {preview && (
        <div role="group" aria-label="Confirm class" style={{ border: '2px dashed var(--line)', borderRadius: 8, padding: 12, marginTop: 8 }}>
          <p style={{ marginTop: 0 }}><strong>{preview.className}</strong> at <strong>{preview.schoolName}</strong>, taught by {preview.teacherName}.</p>
          {!preview.schoolVerified && <p role="note">desloop has not checked this school yet. Only continue if you know this school and teacher.</p>}
          <p>If you continue, this teacher will be able to see {child.displayName}'s name and learning progress. You can remove them at any time.</p>
          <button onClick={confirm} data-testid="confirm-join">Yes, share progress with this class</button>
        </div>
      )}
      </>)}
    </section>
  );
}
const confirm_ = (m: string) => (typeof window !== 'undefined' ? window.confirm(m) : false);

function ClaimChild({ onAdded, setError }: { onAdded: (msg: string) => Promise<void>; setError: (s: string) => void }) {
  const [code, setCode] = useState('');
  return (
    <Section title="My child's school gave me a code">
      <p className="note">If the school already made your child&apos;s login, enter the parent code from the sheet to see their progress here.</p>
      <input placeholder="Parent code" value={code} onChange={(e) => setCode(e.target.value)} data-testid="claim-code" />{' '}
      <button disabled={code.trim().length < 6} onClick={async () => { try { const r = await api<{ displayName: string }>('POST', '/children/claim', { code: code.trim() }); setCode(''); await onAdded(`${r.displayName} is now on your account.`); } catch (e) { setError(e instanceof Error ? e.message : 'That code did not work'); } }}>Link my child</button>
    </Section>
  );
}

function AddChild({ onAdded, setError }: { onAdded: (msg: string) => Promise<void>; setError: (s: string) => void }) {
  const [displayName, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [ageBand, setAge] = useState<'7-12' | '13-17'>('7-12');
  const [busy, setBusy] = useState(false);
  return (
    <Section title="Add a child">
      <form
        onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError('');
          try {
            await api('POST', '/children', { displayName: displayName.trim(), username: username.trim().toLowerCase(), password, ageBand });
            await onAdded(`${displayName.trim()} can now sign in as "${username.trim().toLowerCase()}".`);
            setName(''); setUsername(''); setPassword('');
          } catch (err) { setError((err as Error).message); }
          setBusy(false);
        }}
        style={{ display: 'grid', gap: 10 }}
      >
        <label>Child's first name<input value={displayName} onChange={(e) => setName(e.target.value)} required maxLength={80} style={inputStyle} data-testid="child-name" /></label>
        <label>Username for signing in<input value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={30} autoCapitalize="none" style={inputStyle} data-testid="child-username" /></label>
        <label>Password (at least 6 characters)<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} style={inputStyle} data-testid="child-password" /></label>
        <label>Age group
          <select value={ageBand} onChange={(e) => setAge(e.target.value as typeof ageBand)} style={inputStyle}>
            <option value="7-12">7 to 12</option>
            <option value="13-17">13 to 17</option>
          </select>
        </label>
        <button disabled={busy} data-testid="add-child">{busy ? 'Adding…' : 'Add child'}</button>
      </form>
    </Section>
  );
}
