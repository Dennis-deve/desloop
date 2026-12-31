'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { loadTokens } from '../lib/session';
import { ClassroomPanel } from './classroom';
import { GrowLinks } from './review-panel';
import { Header, Notice, Section, inputStyle } from './shell';

interface School { id: string; name: string; verified: boolean; status?: 'pending' | 'approved' | 'suspended'; seatLimit?: number | null }
interface Class { id: string; name: string; joinCode: string; archived: boolean; school: string; students: number }
interface StudentRow { id: string; displayName: string; ageBand: string; lessonsCompleted: number; lessonsStarted: number; totalLessons: number; quizAttempts: number; quizAverage: number | null; projects: number; lastActive: string | null }

export function TeacherHome({ onSignOut }: { onSignOut: () => void }) {
  const [schools, setSchools] = useState<School[] | null>(null);
  const [classes, setClasses] = useState<Class[]>([]);
  const [open, setOpen] = useState<{ cls: Class; students: StudentRow[] } | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [schoolId, setSchoolId] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([api<School[]>('GET', '/schools'), api<Class[]>('GET', '/classes')]);
      setSchools(s); setClasses(c); setSchoolId((cur) => cur || s[0]?.id || ''); setError('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSignOut(); else setError((e as Error).message);
    }
  }, [onSignOut]);
  useEffect(() => { void load(); }, [load]);

  async function openClass(cls: Class) {
    try {
      const r = await api<{ students: StudentRow[] }>('GET', `/classes/${cls.id}/progress`);
      setOpen({ cls, students: r.students }); setError('');
    } catch (e) { setError((e as Error).message); }
  }

  if (open) {
    return (
      <>
        <button onClick={() => { setOpen(null); void load(); }}>Back to classes</button>
        <h1>{open.cls.name}</h1>
        <p>Class code: <strong data-testid="class-code">{open.cls.joinCode}</strong>. Give this to parents. They choose whether to join.</p>
        <Notice error={error} />
        <ClassroomPanel classId={open.cls.id} className={open.cls.name} code={open.cls.joinCode} students={open.students.map((s) => ({ id: s.id, displayName: s.displayName }))} />
        {open.students.length === 0 ? <p>No students yet. They appear here after a parent joins with the code.</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table data-testid="progress-table" style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr>{['Name', 'Lessons done', 'Started', 'Quiz tries', 'Quiz avg', 'Projects', 'Last active', ''].map((h) => <th key={h} style={{ textAlign: 'left', padding: 6 }}>{h}</th>)}</tr></thead>
              <tbody>
                {open.students.map((s) => (
                  <tr key={s.id}>
                    <td style={{ padding: 6 }}>{s.displayName}</td>
                    <td style={{ padding: 6 }}>{s.lessonsCompleted}/{s.totalLessons}</td>
                    <td style={{ padding: 6 }}>{s.lessonsStarted}</td>
                    <td style={{ padding: 6 }}>{s.quizAttempts}</td>
                    <td style={{ padding: 6 }}>{s.quizAverage !== null ? `${s.quizAverage}%` : '-'}</td>
                    <td style={{ padding: 6 }}>{s.projects}</td>
                    <td style={{ padding: 6 }}>{s.lastActive ? new Date(s.lastActive).toLocaleDateString() : '-'}</td>
                    <td style={{ padding: 6 }}><button onClick={async () => {
                      if (!window.confirm(`Remove ${s.displayName} from this class?`)) return;
                      try { await api('DELETE', `/classes/${open.cls.id}/students/${s.id}`); await openClass(open.cls); } catch (e) { setError((e as Error).message); }
                    }}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p><small>Viewing this page is recorded for the children's parents and the school.</small></p>
      </>
    );
  }

  return (
    <>
      <Header title="Your classes" name={loadTokens()?.displayName} onSignOut={onSignOut} />
      <Notice error={error} />
      <GrowLinks />
      {schools?.length === 0 && (
        <Section title="Join a school first">
          <p>Ask your school administrator to add you using the email you registered with ({'they can do this from their desloop account'}). Then you can make classes.</p>
        </Section>
      )}
      {classes.map((c) => (
        <section key={c.id} className="card">
          <strong>{c.name}</strong> {c.archived && <em>(archived)</em>}
          <div>{c.school} · {c.students} student{c.students === 1 ? '' : 's'} · code <strong>{c.joinCode}</strong></div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button onClick={() => openClass(c)} data-testid={`open-class-${c.name}`}>Open</button>
            <button onClick={async () => { await api('POST', `/classes/${c.id}/archive`, { archived: !c.archived }); await load(); }}>{c.archived ? 'Restore' : 'Archive'}</button>
          </div>
        </section>
      ))}
      {schools && schools.length > 0 && (
        <Section title="New class">
          <form onSubmit={async (e) => {
            e.preventDefault();
            try { await api('POST', '/classes', { schoolId, name: name.trim() }); setName(''); await load(); } catch (err) { setError((err as Error).message); }
          }} style={{ display: 'grid', gap: 10 }}>
            {schools.length > 1 && (
              <label>School<select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} style={inputStyle}>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            )}
            <label>Class name<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} style={inputStyle} data-testid="class-name" /></label>
            <button data-testid="create-class">Create class</button>
          </form>
        </Section>
      )}
    </>
  );
}
