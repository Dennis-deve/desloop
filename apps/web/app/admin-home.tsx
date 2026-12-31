'use client';
import { SchoolInsights, SchoolInvoices } from './classroom';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { loadTokens } from '../lib/session';
import { GrowLinks } from './review-panel';
import { Header, Notice, Section, inputStyle } from './shell';

interface School { id: string; name: string; verified: boolean; status?: 'pending' | 'approved' | 'suspended'; seatLimit?: number | null }
interface Overview { campuses?: { id: string; name: string; classes: number; students: number }[]; classes: { id: string; name: string; teacher: string; students: number; archived: boolean; campusId?: string | null; campus?: string | null }[]; teachers: { id: string; displayName: string; email: string }[] }

export function AdminHome({ onSignOut }: { onSignOut: () => void }) {
  const [schools, setSchools] = useState<School[] | null>(null);
  const [overviews, setOverviews] = useState<Record<string, Overview>>({});
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [name, setName] = useState('');

  const load = useCallback(async () => {
    try {
      const s = await api<School[]>('GET', '/schools');
      setSchools(s);
      const o: Record<string, Overview> = {};
      for (const sc of s) o[sc.id] = await api<Overview>('GET', `/schools/${sc.id}/overview`);
      setOverviews(o); setError('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSignOut(); else setError((e as Error).message);
    }
  }, [onSignOut]);
  useEffect(() => { void load(); }, [load]);

  return (
    <>
      <Header title="Your school" name={loadTokens()?.displayName} onSignOut={onSignOut} />
      <Notice error={error} ok={ok} />
      <GrowLinks />
      <SchoolInvoices />
      {schools?.map((s) => <SchoolCard key={s.id} school={s} overview={overviews[s.id]} onChanged={load} setOk={setOk} setError={setError} />)}
      <Section title="Register a school">
        <form onSubmit={async (e) => {
          e.preventDefault();
          try { await api('POST', '/schools', { name: name.trim() }); setName(''); setOk('School registered.'); await load(); } catch (err) { setError((err as Error).message); }
        }} style={{ display: 'grid', gap: 10 }}>
          <label>School name<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} style={inputStyle} data-testid="school-name" /></label>
          <button data-testid="create-school">Register school</button>
        </form>
      </Section>
    </>
  );
}

function SchoolCard({ school, overview, onChanged, setOk, setError }: { school: School; overview?: Overview; onChanged: () => Promise<void>; setOk: (s: string) => void; setError: (s: string) => void }) {
  const [campus, setCampus] = useState('');
  const [email, setEmail] = useState('');
  return (
    <Section title={school.name}>
      {school.status === 'pending' && <p role="note" data-testid="school-pending">This school is waiting for approval by desloop. You can set up classes now. Adding pupils opens as soon as it is approved, and we will email you.</p>}
      {school.status === 'suspended' && <p role="alert" className="msg error">This school account is paused. Please contact desloop.</p>}
      {school.status === 'approved' && school.seatLimit != null && <p role="note">Your school has {school.seatLimit} pupil seats.</p>}
      {school.status === 'approved' && !school.verified && <p role="note">desloop has not verified this school yet. Parents will see a notice when they are asked to join a class.</p>}
      <h3>Teachers</h3>
      {overview?.teachers.length === 0 && <p>No teachers added yet.</p>}
      <ul>{overview?.teachers.map((t) => <li key={t.id}>{t.displayName} ({t.email})</li>)}</ul>
      <form onSubmit={async (e) => {
        e.preventDefault(); setOk(''); setError('');
        try { await api('POST', `/schools/${school.id}/teachers`, { email: email.trim() }); setEmail(''); setOk('Teacher added.'); await onChanged(); } catch (err) { setError((err as Error).message); }
      }} style={{ display: 'grid', gap: 8 }}>
        <label>Add a teacher by the email they registered with<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={inputStyle} data-testid="teacher-email" /></label>
        <button data-testid="add-teacher">Add teacher</button>
      </form>
      <h3>Classes</h3>
      <SchoolInsights schoolId={school.id} />
      {overview?.classes.length === 0 && <p>No classes yet.</p>}
      <ul>{overview?.classes.map((c) => (
        <li key={c.id}>{c.name}, taught by {c.teacher}: {c.students} student{c.students === 1 ? '' : 's'}{c.archived ? ' (archived)' : ''}
          {(overview.campuses?.length ?? 0) > 0 && (
            <> · <select aria-label={`Campus for ${c.name}`} value={c.campusId ?? ''} onChange={async (e) => { try { await api('POST', `/schools/${school.id}/classes/${c.id}/campus`, { campusId: e.target.value || null }); await onChanged(); } catch (err) { setError((err as Error).message); } }}>
              <option value="">No campus</option>{overview.campuses!.map((ca) => <option key={ca.id} value={ca.id}>{ca.name}</option>)}</select></>
          )}
        </li>))}</ul>
      <h3>Campuses</h3>
      <p><small>For a school with more than one site. Add a campus, then place each class on one.</small></p>
      <ul>{overview?.campuses?.map((ca) => <li key={ca.id}>{ca.name}: {ca.classes} class(es), {ca.students} student(s)</li>)}</ul>
      <form onSubmit={async (e) => { e.preventDefault(); try { await api('POST', `/schools/${school.id}/campuses`, { name: campus.trim() }); setCampus(''); setOk('Campus added.'); await onChanged(); } catch (err) { setError((err as Error).message); } }} style={{ display: 'flex', gap: 8 }}>
        <input value={campus} onChange={(e) => setCampus(e.target.value)} placeholder="Campus name" aria-label="Campus name" data-testid="campus-name" />
        <button disabled={campus.trim().length < 2} data-testid="campus-add">Add campus</button>
      </form>
      <p><small>School administrators see counts only. Individual progress is shared by parents with each class teacher.</small></p>
    </Section>
  );
}
