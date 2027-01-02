'use client';
import { parseRoster } from '../lib/roster-csv';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { printInvoice } from './founder-tools';
import { Notice, Section } from './shell';

interface Student { id: string; displayName: string }
interface Hw { id: string; title: string; note?: string; dueOn?: string; done: number; total: number; overdue: boolean; waiting: string[] }
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
function printHtml(title: string, body: string) {
  const w = window.open('', '_blank'); if (!w) return;
  w.document.write(`<!doctype html><title>${esc(title)}</title><body style="font-family:sans-serif;max-width:680px;margin:40px auto;line-height:1.5">${body}</body>`); w.document.close(); w.print();
}

/** Everything a teacher does with one class, in tabs: homework, messages, insights, term reports and the letter for parents. */
export function ClassroomPanel({ classId, className, code, students }: { classId: string; className: string; code: string; students: Student[] }) {
  const [tab, setTab] = useState<'homework' | 'messages' | 'insights' | 'reports' | 'pupils' | 'attendance' | 'plan'>('homework');
  const [error, setError] = useState(''); const [ok, setOk] = useState('');
  const fail = (e: unknown) => { setOk(''); setError((e as Error).message); };
  return (
    <section className="card" data-testid="classroom">
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {(['homework', 'plan', 'messages', 'insights', 'attendance', 'reports', 'pupils'] as const).map((t) => <button key={t} className={tab === t ? '' : 'ghost'} onClick={() => { setTab(t); setError(''); setOk(''); }} data-testid={`ctab-${t}`}>{{ homework: '📚 Homework', plan: '🗺 Term plan', messages: '💬 Messages', insights: '💡 Insights', attendance: '🗓 Attendance', reports: '📝 Reports', pupils: '🧒 Add pupils' }[t]}</button>)}
        <button className="ghost" onClick={() => printHtml('Letter to parents', `<h2>${esc(className)} on desloop Academy</h2><p>Dear parent or guardian,</p><p>Our class is using desloop Academy to learn technology skills. If you would like your child to join, sign in to your desloop account, open your child's profile, choose <b>Join a class</b> and enter this code:</p><p style="font-size:32px;letter-spacing:6px"><b>${esc(code)}</b></p><p>Joining is your choice. Your child's teacher will then see their learning progress. You can leave the class at any time.</p>`)}>🖨 Letter for parents</button>
      </div>
      <Notice error={error} ok={ok} />
      {tab === 'homework' && <Homework classId={classId} fail={fail} say={setOk} />}
      {tab === 'messages' && <Messages classId={classId} fail={fail} say={setOk} />}
      {tab === 'insights' && <Insights classId={classId} fail={fail} />}
      {tab === 'plan' && <Pacing classId={classId} fail={fail} say={setOk} />}
      {tab === 'attendance' && <Attendance classId={classId} fail={fail} say={setOk} />}
      {tab === 'pupils' && <Pupils classId={classId} fail={fail} />}
      {tab === 'reports' && <Reports classId={classId} students={students} fail={fail} say={setOk} />}
    </section>
  );
}

function Homework({ classId, fail, say }: { classId: string; fail: (e: unknown) => void; say: (s: string) => void }) {
  const [lessons, setLessons] = useState<{ id: string; title: string }[]>([]);
  const [list, setList] = useState<Hw[]>([]);
  const [f, setF] = useState({ lessonId: '', dueOn: '', note: '' });
  const load = useCallback(async () => { try { setList((await api<any>('GET', `/classes/${classId}/assignments`)).assignments.filter((a: any) => !a.archived)); } catch (e) { fail(e); } }, [classId, fail]);
  useEffect(() => { void load(); api<any>('GET', '/content/catalog').then((c) => { setLessons(c.lessons); setF((x) => ({ ...x, lessonId: c.lessons[0]?.id ?? '' })); }).catch(fail); }, [load, fail]);
  async function set() { try { await api('POST', `/classes/${classId}/assignments`, { lessonId: f.lessonId, ...(f.dueOn ? { dueOn: f.dueOn } : {}), ...(f.note ? { note: f.note } : {}) }); say('Homework set. Parents have been told in the app.'); setF({ ...f, note: '', dueOn: '' }); await load(); } catch (e) { fail(e); } }
  return (
    <div>
      <div style={{ display: 'grid', gap: 8, margin: '12px 0' }}>
        <select value={f.lessonId} onChange={(e) => setF({ ...f, lessonId: e.target.value })} data-testid="hw-lesson">{lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select>
        <label>Due on <input type="date" value={f.dueOn} onChange={(e) => setF({ ...f, dueOn: e.target.value })} data-testid="hw-due" /></label>
        <input placeholder="A note for the class (optional)" maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        <button onClick={set} disabled={!f.lessonId} data-testid="hw-set">Set homework</button>
      </div>
      {list.length === 0 ? <p>No homework yet. One lesson a week keeps the habit going.</p> : (
        <ul data-testid="hw-list" style={{ paddingLeft: 18 }}>
          {list.map((a) => (
            <li key={a.id}><b>{a.title}</b> · {a.done} of {a.total} done{a.dueOn ? ` · due ${a.dueOn}` : ''}{a.overdue ? ' · ⚠ overdue' : ''}
              {a.waiting.length > 0 && a.waiting.length <= 8 && <div><small>Still to do: {a.waiting.join(', ')}</small></div>}
              <button className="ghost small" onClick={async () => { try { await api('POST', `/assignments/${a.id}/archive`); await load(); } catch (e) { fail(e); } }}>Remove</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Messages({ classId, fail, say }: { classId: string; fail: (e: unknown) => void; say: (s: string) => void }) {
  const [posts, setPosts] = useState<{ id: string; body: string; createdAt: string }[]>([]);
  const [body, setBody] = useState('');
  const load = useCallback(async () => { try { setPosts((await api<any>('GET', `/classes/${classId}/posts`)).posts); } catch (e) { fail(e); } }, [classId, fail]);
  useEffect(() => { void load(); }, [load]);
  return (
    <div>
      <textarea rows={3} style={{ width: '100%' }} maxLength={600} placeholder="A short message for the class. Parents see it in the app." value={body} onChange={(e) => setBody(e.target.value)} data-testid="post-body" />
      <button disabled={!body.trim()} onClick={async () => { try { await api('POST', `/classes/${classId}/posts`, { body: body.trim() }); setBody(''); say('Sent to parents and learners.'); await load(); } catch (e) { fail(e); } }} data-testid="post-send">Send message</button>
      <ul>{posts.map((p) => <li key={p.id}>{p.body} <small>· {new Date(p.createdAt).toLocaleDateString()}</small></li>)}</ul>
    </div>
  );
}

function Insights({ classId, fail }: { classId: string; fail: (e: unknown) => void }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => { api<any>('GET', `/classes/${classId}/insights`).then(setD).catch(fail); }, [classId, fail]);
  if (!d) return <p>Loading…</p>;
  return (
    <div data-testid="insights">
      <p><b>{d.activeThisWeek}</b> of {d.students} learners were active in the last 7 days.</p>
      {d.tips.length === 0 ? <p>Nothing needs your attention. 🎉</p> : <ul>{d.tips.map((t: string, i: number) => <li key={i}>{t}</li>)}</ul>}
    </div>
  );
}

function Reports({ classId, students, fail, say }: { classId: string; students: Student[]; fail: (e: unknown) => void; say: (s: string) => void }) {
  const [sid, setSid] = useState(students[0]?.id ?? ''); const [term, setTerm] = useState('Term 1');
  const [r, setR] = useState<any>(null); const [comment, setComment] = useState(''); const [busy, setBusy] = useState(false);
  const q = `/classes/${classId}/students/${sid}/report`;
  async function load() { try { const x = await api<any>('GET', `${q}?term=${encodeURIComponent(term)}`); setR(x); setComment(x.comment); } catch (e) { fail(e); } }
  async function draft() { setBusy(true); try { setComment((await api<any>('POST', `${q}/suggest`)).text); } catch (e) { fail(e); } finally { setBusy(false); } }
  async function save() { try { await api('PUT', `${q}?term=${encodeURIComponent(term)}`, { body: comment }); say('Comment saved.'); } catch (e) { fail(e); } }
  function print() {
    printHtml(`Report ${r.student}`, `<h1>${esc(r.school)}</h1><h2>${esc(r.term)} progress report: ${esc(r.student)}</h2><p>Class: ${esc(r.className)} · Teacher: ${esc(r.teacher)} · ${r.generatedOn}</p><table border="1" cellpadding="8" style="border-collapse:collapse;width:100%"><tr><td>Lessons completed</td><td>${r.lessonsCompleted} of ${r.totalLessons}</td></tr><tr><td>Homework done</td><td>${r.homework.done} of ${r.homework.total}</td></tr><tr><td>Quiz average</td><td>${r.quizAverage ?? 'No quizzes yet'}${r.quizAverage !== null ? '%' : ''}</td></tr><tr><td>Projects built</td><td>${r.projects}</td></tr></table><h3>Recent lessons</h3><ul>${r.lessonTitles.map((t: string) => `<li>${esc(t)}</li>`).join('')}</ul><h3>Teacher's comment</h3><p>${esc(comment)}</p><p style="margin-top:48px">Teacher's signature: ____________________</p>`);
  }
  if (students.length === 0) return <p>Reports appear here once a parent has joined a learner to this class.</p>;
  return (
    <div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        <select value={sid} onChange={(e) => { setSid(e.target.value); setR(null); }} data-testid="rep-student">{students.map((s) => <option key={s.id} value={s.id}>{s.displayName}</option>)}</select>
        <input value={term} onChange={(e) => setTerm(e.target.value)} maxLength={40} style={{ width: 130 }} aria-label="Term" />
        <button onClick={load} data-testid="rep-load">Open report</button>
      </div>
      {r && (
        <div data-testid="report">
          <p>{r.student}: {r.lessonsCompleted} of {r.totalLessons} lessons, homework {r.homework.done} of {r.homework.total}, quiz average {r.quizAverage ?? 'none yet'}, {r.projects} project{r.projects === 1 ? '' : 's'}.</p>
          <textarea rows={4} style={{ width: '100%' }} maxLength={800} placeholder="Your comment for the parent" value={comment} onChange={(e) => setComment(e.target.value)} data-testid="rep-comment" />
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="ghost" onClick={draft} disabled={busy} data-testid="rep-draft">{busy ? 'Drafting…' : '🤖 Draft with AI'}</button>
            <button onClick={save} disabled={!comment.trim()} data-testid="rep-save">Save comment</button>
            <button className="ghost" onClick={print}>🖨 Print report</button>
          </div>
          <small>The AI sees the first name and the numbers only, and its draft is yours to change.</small>
        </div>
      )}
    </div>
  );
}

/** For learners and parents: homework with done marks, and messages from the class. */
export function MyClassroom({ parent = false }: { parent?: boolean }) {
  const [d, setD] = useState<{ children: { studentId: string; name: string; homework: any[]; posts: any[] }[] } | null>(null);
  useEffect(() => { api<any>('GET', '/me/classroom').then(setD).catch(() => setD({ children: [] })); }, []);
  const rows = (d?.children ?? []).filter((c) => c.homework.length || c.posts.length);
  if (!rows.length) return null;
  return (
    <Section title={parent ? '🏫 From school' : '📚 Homework from your teacher'}>
      <div data-testid="my-classroom">
        {rows.map((c) => (
          <div key={c.studentId}>
            {parent && <h4 style={{ marginBottom: 4 }}>{c.name}</h4>}
            <ul>{c.homework.map((h) => <li key={h.id}>{h.done ? '✅' : '⬜'} <b>{h.title}</b>{h.dueOn ? ` · due ${h.dueOn}` : ''} <small>({h.className}{h.note ? `: ${h.note}` : ''})</small></li>)}</ul>
            {c.posts.map((p) => <p key={p.id}>💬 {p.body} <small>· {p.className}</small></p>)}
          </div>
        ))}
      </div>
    </Section>
  );
}

/** For the school admin: how each class is doing across the whole school. */
export function SchoolInsights({ schoolId }: { schoolId: string }) {
  const [d, setD] = useState<any>(null); const [error, setError] = useState('');
  useEffect(() => { api<any>('GET', `/schools/${schoolId}/insights`).then(setD).catch((e) => setError(e.message)); }, [schoolId]);
  if (error) return <Notice error={error} />;
  if (!d) return null;
  return (
    <Section title="📊 How the school is doing">
      <p data-testid="school-totals"><b>{d.totals.activeThisWeek}</b> of {d.totals.learners} learners learned this week across {d.totals.classes} classes.</p>
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{['Class', 'Teacher', 'Learners', 'Active this week', 'Homework set (30 days)'].map((h) => <th key={h} style={{ textAlign: 'left', padding: 6 }}>{h}</th>)}</tr></thead>
        <tbody>{d.classes.map((c: any) => <tr key={c.id}><td style={{ padding: 6 }}>{c.name}</td><td style={{ padding: 6 }}>{c.teacher}</td><td style={{ padding: 6 }}>{c.students}</td><td style={{ padding: 6 }}>{c.activePercent}%</td><td style={{ padding: 6 }}>{c.setLast30}</td></tr>)}</tbody>
      </table></div>
    </Section>
  );
}

/** The school's own invoices, to print or save as PDF. */
export function SchoolInvoices() {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { api<any>('GET', '/school/invoices').then((r) => setList(r.invoices)).catch(() => setList([])); }, []);
  if (!list || list.length === 0) return null;
  return (
    <Section title="🧾 Invoices">
      <ul data-testid="school-invoices">{list.map((i) => <li key={i.id}><b>{i.number}</b> · {i.learners} learners · {i.currency} {(i.amountMinor / 100).toFixed(2)} · {i.status} <button className="ghost small" onClick={() => printInvoice(i)}>Print</button></li>)}</ul>
    </Section>
  );
}

/** Creates logins for a whole class at once. The school confirms it holds the parents' consent; logins are shown once. */
function Pupils({ classId, fail }: { classId: string; fail: (e: unknown) => void }) {
  const [text, setText] = useState('');
  const [band, setBand] = useState<'7-12' | '13-17' | ''>('7-12');
  const [yes, setYes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<any | null>(null);
  const parsed = parseRoster(text, band || null);
  const names = parsed.ok;
  async function file(f: File | undefined) { if (f) setText(await f.text()); }
  async function go() {
    setBusy(true);
    try { setMade(await api('POST', `/classes/${classId}/students/bulk`, { schoolHoldsParentConsent: true, students: names.map((r) => ({ displayName: r.displayName, ageBand: r.ageBand })) })); setText(''); } catch (e) { fail(e); } finally { setBusy(false); }
  }
  function sheet() {
    printHtml('Pupil logins', `<h1>${esc(made.className)}: pupil logins</h1><p>Sign in at ${esc(location.origin)}. Parents: enter the family code in your parent account to see your child's progress. Keep this sheet safe.</p><table border="1" cellpadding="8" style="border-collapse:collapse;width:100%"><tr><th>Name</th><th>Username</th><th>Password</th><th>Parent code</th></tr>${made.students.map((s: any) => `<tr><td>${esc(s.displayName)}</td><td>${esc(s.username)}</td><td>${esc(s.password)}</td><td>${esc(s.claimCode)}</td></tr>`).join('')}</table>`);
  }
  return (
    <div data-testid="pupils">
      <p className="note">Upload a spreadsheet saved as CSV (columns: Name, Age) or type one pupil per line. Up to 200 at a time. The school makes the logins; parents can later link to their child with the parent code.</p>
      <label>Spreadsheet (.csv)<input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => void file(e.target.files?.[0])} data-testid="pupil-file" /></label>
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Kofi Mensah\nAma Owusu'} data-testid="pupil-names" style={{ width: '100%' }} />
      <label>Age when the list has none <select value={band} onChange={(e) => setBand(e.target.value as any)} data-testid="pupil-band"><option value="7-12">Ages 7 to 12</option><option value="13-17">Ages 13 to 17</option><option value="">No default</option></select></label>
      {parsed.rows.length > 0 && <div data-testid="pupil-preview">
        <p><b>{names.length}</b> ready{parsed.problems.length > 0 && <>, <b style={{ color: '#b91c1c' }}>{parsed.problems.length}</b> to fix</>}.</p>
        {parsed.problems.length > 0 && <ul role="alert">{parsed.problems.slice(0, 10).map((r) => <li key={r.line}>Line {r.line}{r.displayName ? ` (${r.displayName})` : ''}: {r.problem}</li>)}{parsed.problems.length > 10 && <li>…and {parsed.problems.length - 10} more.</li>}</ul>}
      </div>}
      <label style={{ display: 'block', margin: '8px 0' }}><input type="checkbox" checked={yes} onChange={(e) => setYes(e.target.checked)} data-testid="pupil-consent" /> I confirm this school holds the parents&apos; or guardians&apos; consent for these pupils to use desloop. This is recorded.</label>
      <button disabled={!yes || busy || names.length === 0 || names.length > 200 || parsed.problems.length > 0} onClick={go} data-testid="pupil-create">{busy ? 'Creating…' : `Create ${names.length || ''} logins`}</button>
      {made && <div data-testid="pupil-logins">
        <h4>Logins (shown only now)</h4>
        <button className="ghost small" onClick={sheet}>Print login sheet</button>
        <ul>{made.students.map((s: any) => <li key={s.username}>{s.displayName}: <b>{s.username}</b> / <b>{s.password}</b> · parent code {s.claimCode}</li>)}</ul>
      </div>}
    </div>
  );
}

type Mark = 'present' | 'late' | 'absent' | 'excused';
const MARKS: [Mark, string][] = [['present', 'Here'], ['late', 'Late'], ['absent', 'Absent'], ['excused', 'Excused']];
const todayStr = () => new Date().toISOString().slice(0, 10);

/** The daily register: tap a status for each pupil, save. Parents who joined are told in the app when their child is marked absent. */
function Attendance({ classId, fail, say }: { classId: string; fail: (e: unknown) => void; say: (s: string) => void }) {
  const [day, setDay] = useState(todayStr());
  const [reg, setReg] = useState<{ students: { id: string; name: string; status: Mark | null; note: string | null }[] } | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [sum, setSum] = useState<{ daysMarked: number; pupils: { id: string; name: string; present: number; late: number; absent: number; excused: number; rate: number | null; absentInARow: number }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await api<any>('GET', `/classes/${classId}/attendance?date=${day}`); setReg(r);
      setMarks(Object.fromEntries(r.students.filter((s: any) => s.status).map((s: any) => [s.id, s.status])));
      setSum(await api<any>('GET', `/classes/${classId}/attendance/summary?days=30`));
    } catch (e) { fail(e); }
  }, [classId, day, fail]);
  useEffect(() => { void load(); }, [load]);
  const save = async () => {
    setBusy(true);
    try { await api('PUT', `/classes/${classId}/attendance`, { day, marks: Object.entries(marks).map(([studentId, status]) => ({ studentId, status })) }); say('Register saved.'); await load(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  if (!reg) return <p>Loading…</p>;
  const count = Object.keys(marks).length;
  return (
    <div data-testid="attendance">
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label>Day <input type="date" value={day} max={todayStr()} onChange={(e) => e.target.value && setDay(e.target.value)} data-testid="att-day" /></label>
        <button className="ghost small" onClick={() => setMarks(Object.fromEntries(reg.students.map((s) => [s.id, marks[s.id] ?? 'present'])))} data-testid="att-all">Mark everyone not yet marked as here</button>
      </div>
      {reg.students.length === 0 && <p>No pupils in this class yet.</p>}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {reg.students.map((s) => (
          <li key={s.id} className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '4px 0' }} data-testid="att-row">
            <span style={{ minWidth: 160 }}>{s.name}</span>
            {MARKS.map(([k, label]) => <button key={k} type="button" className={marks[s.id] === k ? '' : 'ghost'} aria-pressed={marks[s.id] === k} onClick={() => setMarks({ ...marks, [s.id]: k })} data-testid={`att-${s.name.split(' ')[0]}-${k}`}>{label}</button>)}
          </li>
        ))}
      </ul>
      <button disabled={busy || count === 0} onClick={save} data-testid="att-save">{busy ? 'Saving…' : `Save register (${count} marked)`}</button>
      {sum && sum.daysMarked > 0 && (
        <>
          <h4>Last 30 days ({sum.daysMarked} days marked)</h4>
          <table data-testid="att-summary"><thead><tr><th>Pupil</th><th>Here</th><th>Late</th><th>Absent</th><th>Excused</th><th>Attendance</th></tr></thead><tbody>
            {sum.pupils.map((p) => <tr key={p.id}><td>{p.name}{p.absentInARow >= 3 && <b title="Absent several days in a row" style={{ color: '#b91c1c' }}> ⚠ {p.absentInARow} days in a row</b>}</td><td>{p.present}</td><td>{p.late}</td><td>{p.absent}</td><td>{p.excused}</td><td>{p.rate === null ? '–' : `${p.rate}%`}</td></tr>)}
          </tbody></table>
        </>
      )}
    </div>
  );
}

interface PaceWeek { week: number; startsOn: string; endsOn: string; state: 'past' | 'current' | 'upcoming'; rate: number | null; behind: boolean; lessons: { id: string; title: string; minutes: number | null; assigned: boolean; finished: number }[] }
interface PaceView { plan: { course: string; startDate: string; perWeek: number; totalLessons: number; totalWeeks: number; endsOn: string } | null; courses: { course: string; lessons: number }[]; students?: number; currentWeek?: number | null; notStarted?: boolean; finished?: boolean; advice?: string | null; weeks?: PaceWeek[] }

/** A term plan: pick a course, a start date and how many lessons a week. Each week can be set as homework in one tap, and the plan shows whether the class is keeping up. */
function Pacing({ classId, fail, say }: { classId: string; fail: (e: unknown) => void; say: (s: string) => void }) {
  const [v, setV] = useState<PaceView | null>(null);
  const [course, setCourse] = useState(''); const [start, setStart] = useState(new Date().toISOString().slice(0, 10)); const [per, setPer] = useState(2);
  const [editing, setEditing] = useState(false); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const r = await api<PaceView>('GET', `/classes/${classId}/pacing`); setV(r); setCourse((c) => c || r.plan?.course || r.courses[0]?.course || ''); } catch (e) { fail(e); } }, [classId, fail]);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { setBusy(true); try { await fn(); say(done); setEditing(false); await load(); } catch (e) { fail(e); } finally { setBusy(false); } };
  if (!v) return <p>Loading…</p>;
  const form = (
    <div data-testid="pace-form">
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <label>Course <select value={course} onChange={(e) => setCourse(e.target.value)} data-testid="pace-course">{v.courses.map((c) => <option key={c.course} value={c.course}>{c.course} ({c.lessons} lessons)</option>)}</select></label>
        <label>Starts on <input type="date" value={start} onChange={(e) => setStart(e.target.value)} data-testid="pace-start" /></label>
        <label>Lessons a week <select value={per} onChange={(e) => setPer(Number(e.target.value))} data-testid="pace-per">{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
      </div>
      <button disabled={busy || !course} onClick={() => void run(() => api('PUT', `/classes/${classId}/pacing`, { course, startDate: start, perWeek: per }), 'Plan saved.')} data-testid="pace-save">{busy ? 'Saving…' : 'Save plan'}</button>
    </div>
  );
  if (!v.plan) return <div data-testid="pacing"><p className="note">Spread a course over the term so the class always knows what comes next.</p>{form}</div>;
  return (
    <div data-testid="pacing">
      <p><b>{v.plan.course}</b>: {v.plan.totalLessons} lessons, {v.plan.perWeek} a week, {v.plan.totalWeeks} weeks, {v.plan.startDate} to {v.plan.endsOn}.{' '}
        <button className="ghost small" onClick={() => setEditing(!editing)}>{editing ? 'Cancel' : 'Change plan'}</button>{' '}
        <button className="ghost small" onClick={() => { if (window.confirm('Remove this plan? Homework already set stays.')) void run(() => api('DELETE', `/classes/${classId}/pacing`), 'Plan removed.'); }}>Remove</button></p>
      {editing && form}
      {v.advice && <p role="alert" className="msg error" data-testid="pace-advice">{v.advice}</p>}
      {v.notStarted && <p>The plan starts on {v.plan.startDate}.</p>}
      {v.finished && <p>The plan is finished.</p>}
      <ol style={{ paddingLeft: 20 }}>
        {(v.weeks ?? []).map((w) => (
          <li key={w.week} style={{ margin: '10px 0', fontWeight: w.state === 'current' ? 600 : 400 }} data-testid={`pace-week-${w.week}`}>
            Week {w.week} <small>({w.startsOn}){w.state === 'current' ? ' · this week' : ''}{w.rate !== null && w.state !== 'upcoming' ? ` · class finished ${w.rate}%` : ''}{w.behind ? ' · ⚠ behind' : ''}</small>
            <ul>{w.lessons.map((l) => <li key={l.id} style={{ fontWeight: 400 }}>{l.title}{l.minutes ? ` (${l.minutes} min)` : ''}{l.assigned ? ' ✓ set as homework' : ''}</li>)}</ul>
            {w.lessons.some((l) => !l.assigned) && <button className="ghost small" disabled={busy} onClick={() => void run(() => api('POST', `/classes/${classId}/pacing/weeks/${w.week}/assign`), `Week ${w.week} set as homework.`)} data-testid={`pace-assign-${w.week}`}>Set week {w.week} as homework</button>}
          </li>
        ))}
      </ol>
    </div>
  );
}
