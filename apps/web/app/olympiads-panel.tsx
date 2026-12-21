'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { loadTokens } from '../lib/session';
import { Msg, errText } from './ui-bits';
import { useT } from './use-t';

interface Oly { id: string; title: string; description: string; opensAt: string; closesAt: string; minutes: number; questions: number; state: 'soon' | 'open' | 'running' | 'done' | 'closed'; score?: number; maxScore?: number }
interface Running { id: string; title: string; deadline: string; questions: { prompt: string; choices: string[] }[] }

export function OlympiadsPanel() {
  const t = useT();
  const [list, setList] = useState<Oly[]>([]);
  const [run, setRun] = useState<Running | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<{ score: number; maxScore: number; band: string | null; note: string | null; late: boolean } | null>(null);
  const [error, setError] = useState('');
  const student = loadTokens()?.role === 'student';
  const load = useCallback(() => api<Oly[]>('GET', '/olympiads').then(setList).catch((e) => setError(errText(e))), []);
  useEffect(() => { void load(); }, [load]);
  const submit = useCallback(async () => {
    if (!run) return;
    try { setResult(await api('POST', `/olympiads/${run.id}/submit`, { answers: run.questions.map((_, i) => answers[i] ?? -1) })); setRun(null); void load(); } catch (e) { setError(errText(e)); }
  }, [run, answers, load]);
  // The clock is on the server; this one only warns and hands in when time is up.
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!run) return;
    const t = setInterval(() => { const s = Math.max(0, Math.round((+new Date(run.deadline) - Date.now()) / 1000)); setLeft(s); if (s === 0) { clearInterval(t); void submit(); } }, 1000);
    return () => clearInterval(t);
  }, [run, submit]);

  if (run) return (
    <section data-testid="oly-run">
      <h2>{run.title}</h2>
      <p role="timer" data-testid="oly-timer">⏱️ {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left</p>
      {run.questions.map((q, i) => (
        <fieldset key={i} className="card"><legend>{i + 1}. {q.prompt}</legend>
          {q.choices.map((c, j) => <label key={j} style={{ display: 'block' }}><input type="radio" name={`q${i}`} checked={answers[i] === j} onChange={() => { const a = [...answers]; a[i] = j; setAnswers(a); }} /> {c}</label>)}
        </fieldset>
      ))}
      <Msg error={error} />
      <button onClick={() => void submit()} data-testid="oly-submit">Hand in</button>
    </section>
  );
  return (
    <section data-testid="olympiads">
      <h2>🏆 {t('olympiads.title')}</h2>
      <p>Timed contests for your age group. You see your own score and a band such as “Top quarter”. Children are never ranked in public.</p>
      <Msg error={error} />
      {result && <div className="card reallife" data-testid="oly-result"><h3>You scored {result.score} / {result.maxScore}{result.late ? ' (handed in late)' : ''}</h3><p>{result.band ?? result.note}</p></div>}
      {list.length === 0 && <p>No contests open for your age group right now.</p>}
      {list.map((o) => (
        <article key={o.id} className="card" data-testid={`oly-${o.state}`}>
          <h3>{o.title}</h3><p>{o.description}</p>
          <p><small>{o.questions} questions · {o.minutes} minutes · closes {new Date(o.closesAt).toLocaleString()}</small></p>
          {o.state === 'done' && <p>✅ Handed in: {o.score} / {o.maxScore}</p>}
          {o.state === 'soon' && <p>Opens {new Date(o.opensAt).toLocaleString()}</p>}
          {o.state === 'closed' && <p>Closed</p>}
          {student && (o.state === 'open' || o.state === 'running') && <button data-testid="oly-start" onClick={async () => { try { setRun(await api('POST', `/olympiads/${o.id}/start`)); setAnswers([]); setResult(null); setError(''); } catch (e) { setError(errText(e)); } }}>{o.state === 'running' ? 'Continue' : 'Start'}</button>}
        </article>
      ))}
    </section>
  );
}

/** Admin: make a contest from plain lines. One question per line: Question | choice | choice | choice | number of the right choice (1 is the first). */
export function OlympiadsAdmin() {
  const [rows, setRows] = useState<{ id: string; title: string; division: string; entries: number; published: boolean }[]>([]);
  const [f, setF] = useState({ title: '', description: '', division: '7-12', opensAt: '', closesAt: '', minutes: 30, published: true, text: '' });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', '/olympiads/admin').then(setRows).catch(() => undefined), []);
  useEffect(() => { void load(); }, [load]);
  return (
    <section className="card" data-testid="olympiads-admin">
      <h2>🏆 Olympiads</h2>
      <Msg error={error} ok={msg} />
      {rows.map((r) => <p key={r.id}>{r.title} · {r.division} · {r.entries} entries {r.published ? '' : '(draft)'}</p>)}
      <label>Title <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="oly-title" /></label>
      <label>Description <input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      <label>Age group <select value={f.division} onChange={(e) => setF({ ...f, division: e.target.value })}><option>7-12</option><option>13-17</option><option>adult</option></select></label>
      <label>Opens <input type="datetime-local" value={f.opensAt} onChange={(e) => setF({ ...f, opensAt: e.target.value })} data-testid="oly-opens" /></label>
      <label>Closes <input type="datetime-local" value={f.closesAt} onChange={(e) => setF({ ...f, closesAt: e.target.value })} data-testid="oly-closes" /></label>
      <label>Minutes to finish <input type="number" min={5} max={180} value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })} /></label>
      <label>Questions (at least 3) <textarea rows={6} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="What does HTML stand for? | HyperText Markup Language | Home Tool Markup | None | 1" data-testid="oly-questions" /></label>
      <label><input type="checkbox" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} /> Publish now</label>
      <button data-testid="oly-create" onClick={async () => {
        setError(''); setMsg('');
        try {
          const questions = f.text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const p = l.split('|').map((x) => x.trim()); const ans = Number(p.pop()) - 1; return { prompt: p[0], choices: p.slice(1), answer: ans }; });
          await api('POST', '/olympiads', { title: f.title, description: f.description, division: f.division, opensAt: new Date(f.opensAt).toISOString(), closesAt: new Date(f.closesAt).toISOString(), minutes: f.minutes, published: f.published, questions });
          setMsg('Saved'); void load();
        } catch (e) { setError(errText(e)); }
      }}>Create</button>
    </section>
  );
}

const LABELS: Record<string, string> = { judge0: 'Java, C++ and more (Judge0)', ai: 'AI service', email: 'Email (Resend)', sms: "Text messages (Africa's Talking)", google: 'Sign in with Google', microsoft: 'Sign in with Microsoft', apple: 'Sign in with Apple', push: 'Phone alerts (push)' };

/** Admin: which outside services are set up, with a live test for each. */
export function ConnectionsAdmin() {
  const [rows, setRows] = useState<{ name: string; configured: boolean; how: string }[]>([]);
  const [res, setRes] = useState<Record<string, { ok?: boolean; detail: string }>>({});
  useEffect(() => { api('GET', '/connections').then(setRows).catch(() => undefined); }, []);
  return (
    <section className="card" data-testid="connections-admin">
      <h2>🔌 Connections</h2>
      <p>Each outside service stays off until its keys are set on the server. Press Test to check it answers. Keys are never shown here.</p>
      {rows.map((r) => (
        <div key={r.name} className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
          <b style={{ minWidth: 220 }}>{LABELS[r.name] ?? r.name}</b>
          <span className={`chip ${r.configured ? 'good' : ''}`}>{r.configured ? 'Set up' : 'Not set up'}</span>
          <button className="ghost small" data-testid={`test-${r.name}`} onClick={async () => { setRes({ ...res, [r.name]: await api('POST', `/connections/test/${r.name}`) }); }}>Test</button>
          <small>{res[r.name] ? `${res[r.name].ok ? '✅' : '⚠️'} ${res[r.name].detail}` : r.configured ? '' : `Needs ${r.how}`}</small>
        </div>
      ))}
    </section>
  );
}

/** Admin: good answers your team wrote. The AI mentor searches these like lesson text. Never put a learner's words or details here. */
export function ApprovedAnswersAdmin() {
  const [rows, setRows] = useState<{ id: string; question: string; answer: string; ageBand: string | null; active: boolean }[]>([]);
  const [q, setQ] = useState('');
  const [a, setA] = useState('');
  const [band, setBand] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', '/mentor/approved').then(setRows).catch((e) => setError(errText(e))), []);
  useEffect(() => { void load(); }, [load]);
  return (
    <section className="card" data-testid="approved-admin">
      <h2>🧠 Approved AI answers</h2>
      <p>Write the answer you want the mentor to give to a common question. It is searched along with the lessons. Do not paste anything a child wrote or any personal details.</p>
      <Msg error={error} />
      <label>Question <input value={q} onChange={(e) => setQ(e.target.value)} data-testid="qa-question" /></label>
      <label>Answer <textarea rows={3} value={a} onChange={(e) => setA(e.target.value)} data-testid="qa-answer" /></label>
      <label>For <select value={band} onChange={(e) => setBand(e.target.value)}><option value="">Everyone</option><option>7-12</option><option>13-17</option><option>adult</option></select></label>
      <button data-testid="qa-add" onClick={async () => { setError(''); try { await api('POST', '/mentor/approved', { question: q, answer: a, ageBand: band || null }); setQ(''); setA(''); void load(); } catch (e) { setError(errText(e)); } }}>Add</button>
      {rows.map((r) => (
        <div key={r.id} className="card" style={{ marginTop: 8 }}>
          <b>{r.question}</b> <small>{r.ageBand ?? 'everyone'}{r.active ? '' : ' · off'}</small>
          <p>{r.answer}</p>
          <button className="ghost small" onClick={async () => { await api('PUT', `/mentor/approved/${r.id}`, { question: r.question, answer: r.answer, ageBand: r.ageBand, active: !r.active }); void load(); }}>{r.active ? 'Turn off' : 'Turn on'}</button>{' '}
          <button className="ghost small" onClick={async () => { await api('DELETE', `/mentor/approved/${r.id}`); void load(); }}>Delete</button>
        </div>
      ))}
    </section>
  );
}
