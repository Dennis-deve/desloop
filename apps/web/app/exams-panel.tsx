'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Msg, errText } from './ui-bits';

interface Exam { id: string; title: string; courseId: string; questions: number; minutes: number; passPercent: number; feeMinor: number; currency: string }
interface Entry { id: string; examId: string; studentId: string; reference: string; status: string; score: number | null; passed: boolean | null; certificate: string | null }
interface Sitting { entryId: string; title: string; minutes: number; msLeft: number; questions: { question: string; choices: string[] }[] }
const money = (m: number, c: string) => (m === 0 ? 'Free' : `${c} ${(m / 100).toFixed(2)}`);

/** Certification exams: paid per sitting, questions picked and graded by the server. */
export function Exams({ role }: { role: 'student' | 'parent' }) {
  const [data, setData] = useState<{ exams: Exam[]; entries: Entry[] } | null>(null);
  const [kids, setKids] = useState<{ id: string; displayName: string }[]>([]);
  const [child, setChild] = useState('');
  const [sit, setSit] = useState<Sitting | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState(''); const [ok, setOk] = useState('');
  async function load() { try { setData(await api('GET', '/exams')); } catch (e) { setError(errText(e)); } }
  useEffect(() => { void load(); if (role === 'parent') api<any>('GET', '/children').then((r) => { const k = r.children ?? r; setKids(k); setChild(k[0]?.id ?? ''); }).catch(() => {}); }, [role]);
  async function buy(x: Exam) {
    setError(''); setOk('');
    try { const r = await api<any>('POST', `/exams/${x.id}/enter`, role === 'parent' ? { studentId: child } : {}); if (r.authorizationUrl) { window.location.href = r.authorizationUrl; return; } setOk('Entry ready. The learner can start the exam now.'); await load(); } catch (e) { setError(errText(e)); }
  }
  async function check(ref: string) { setError(''); try { const r = await api<any>('POST', `/exams/verify/${ref}`); setOk(r.status === 'paid' ? 'Payment confirmed.' : 'Payment not confirmed yet.'); await load(); } catch (e) { setError(errText(e)); } }
  async function start(id: string) { setError(''); setResult(null); try { const s = await api<Sitting>('POST', `/exams/entries/${id}/start`); setSit(s); setAnswers(new Array(s.questions.length).fill(-1)); } catch (e) { setError(errText(e)); } }
  async function submit() {
    if (!sit) return; setError('');
    try { setResult(await api('POST', `/exams/entries/${sit.entryId}/submit`, { answers: answers.map((a) => Math.max(a, 0)) })); setSit(null); await load(); } catch (e) { setError(errText(e)); }
  }
  if (sit) return (
    <section className="card" data-testid="exam-sitting">
      <h2>{sit.title}</h2><p className="note">You have {sit.minutes} minutes from when you started. Answer every question, then send.</p>
      <Msg error={error} />
      {sit.questions.map((q, i) => (<fieldset key={i}><legend><b>{i + 1}. {q.question}</b></legend>
        {q.choices.map((c, j) => <label key={j} style={{ display: 'block' }}><input type="radio" name={`q${i}`} checked={answers[i] === j} onChange={() => setAnswers(answers.map((a, k) => (k === i ? j : a)))} /> {c}</label>)}</fieldset>))}
      <button onClick={submit} disabled={answers.includes(-1)} data-testid="exam-submit">Send my answers</button>
    </section>
  );
  return (
    <div data-testid="exams">
      <Msg error={error} ok={ok} />
      {result && <section className="card" data-testid="exam-result"><h3>{result.passed ? '🎉 You passed!' : 'Not this time'}</h3><p>Score {result.score}% ({result.correct} of {result.total} right).{result.note ? ` ${result.note}` : ''}</p>{result.certificate && <p>Certificate code: <b>{result.certificate}</b></p>}</section>}
      {role === 'parent' && kids.length > 0 && <label>Buy for <select value={child} onChange={(e) => setChild(e.target.value)}>{kids.map((k) => <option key={k.id} value={k.id}>{k.displayName}</option>)}</select></label>}
      {data?.exams.length === 0 && <p>No exams are open yet.</p>}
      {data?.exams.map((x) => (<section className="card" key={x.id}><h3>{x.title}</h3>
        <p>{x.questions} questions · {x.minutes} minutes · pass mark {x.passPercent}% · {money(x.feeMinor, x.currency)}</p>
        <p className="note">You need to finish every lesson in the course first. One paid entry is one sitting.</p>
        <button onClick={() => buy(x)} disabled={role === 'parent' && !child} data-testid="exam-buy">{role === 'parent' ? 'Buy an entry for my child' : 'Get an entry'}</button></section>))}
      {data && data.entries.length > 0 && <section className="card"><h3>Your entries</h3><ul>{data.entries.map((e) => (<li key={e.id}>{e.examId} · {e.status === 'done' ? (e.passed ? `passed ${e.score}% · certificate ${e.certificate}` : `score ${e.score}%`) : e.status}{' '}
        {e.status === 'pending' && <button className="ghost small" onClick={() => check(e.reference)}>Check payment</button>}
        {e.status === 'paid' || e.status === 'started' ? (role === 'student' ? <button className="small" onClick={() => start(e.id)} data-testid="exam-start">{e.status === 'started' ? 'Continue' : 'Start exam'}</button> : <small> ready for your child to start</small>) : null}</li>))}</ul></section>}
    </div>
  );
}
