'use client';
import { VideoStudio } from './video-studio';
import { useState } from 'react';
import { api } from '../lib/api';
import { Msg, errText } from './ui-bits';
import { Section } from './shell';

interface Brief { text: string; warnings: string[]; generatedAt: string }
interface Preview { enabled: boolean; rules: { key: string; what: string; why: string; olderThanDays: number; rows: number }[]; kept: string[] }

/** A short, plain-words brief of the platform numbers. Only counts are sent to the AI: no names, emails or messages. */
export function ChiefOfStaff() {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function make() { setBusy(true); setError(''); try { setBrief(await api<Brief>('POST', '/insights/brief')); } catch (e) { setError(errText(e)); } finally { setBusy(false); } }
  return (
    <Section title="🧭 Chief of Staff brief">
      <p style={{ marginTop: 0 }}>An AI agent reads today&apos;s platform numbers and writes what they say, what needs your attention and three things to do this week. Only counts are sent. It can be wrong, so check anything important against the numbers.</p>
      <Msg error={error} />
      <button onClick={make} disabled={busy} data-testid="make-brief">{busy ? 'Writing…' : brief ? 'Write a fresh brief' : 'Write today’s brief'}</button>
      {brief && (<div data-testid="brief">
        {brief.warnings.map((w, i) => <p key={i} role="alert" className="msg error">{w}</p>)}
        <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{brief.text}</pre>
        <p className="note">Written {new Date(brief.generatedAt).toLocaleString()}</p>
      </div>)}
    </Section>
  );
}

/** Preview and run the clean-up of operational data. Learning, safeguarding and money records are never touched. */
export function DataCleanup() {
  const [pre, setPre] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  async function look() { setError(''); setOk(''); try { setPre(await api<Preview>('GET', '/admin/retention')); } catch (e) { setError(errText(e)); } }
  async function run() {
    if (!window.confirm('This permanently removes the rows listed. Continue?')) return;
    setError(''); try { const r = await api<{ skipped: boolean; removed: Record<string, number> }>('POST', '/admin/retention/run'); setOk(r.skipped ? 'Another clean-up is already running.' : `Done. Removed ${Object.values(r.removed).reduce((a, b) => a + b, 0)} rows.`); await look(); } catch (e) { setError(errText(e)); }
  }
  return (
    <Section title="🧹 Data clean-up">
      <p style={{ marginTop: 0 }}>Removes old operational data that has no reason to stay. It never touches learning progress, projects, safeguarding cases, payments or payout and tax records. Those are kept for the periods in the privacy policy.</p>
      <Msg error={error} ok={ok} />
      <button className="ghost" onClick={look} data-testid="cleanup-look">Preview what would be removed</button>
      {pre && (<div data-testid="cleanup">
        <p className="note">{pre.enabled ? 'The daily automatic clean-up is ON.' : 'The daily automatic clean-up is OFF. Set RETENTION_ENABLED=true on the API to turn it on.'}</p>
        <table><tbody>{pre.rules.map((r) => <tr key={r.key}><td><b>{r.what}</b><br /><small>{r.why} Older than {r.olderThanDays} days.</small></td><td>{r.rows}</td></tr>)}</tbody></table>
        <p className="note">Always kept: {pre.kept.join('; ')}.</p>
        <button onClick={run} disabled={pre.rules.every((r) => r.rows === 0)}>Remove them now</button>
      </div>)}
    </Section>
  );
}

/** A small "ask the AI" button for staff. It only suggests; the person decides. */
export function AssistButton({ path, label = '🤖 Suggest' }: { path: string; label?: string }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() { setBusy(true); setError(''); try { const r = await api<{ text: string }>('POST', path); setText(r.text); } catch (e) { setError(errText(e)); } finally { setBusy(false); } }
  return (
    <span>
      <button className="ghost small" onClick={go} disabled={busy} data-testid="assist-btn">{busy ? 'Thinking…' : label}</button>
      {error && <span role="alert" className="msg error"> {error}</span>}
      {text && <pre data-testid="assist-text" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{text}<small>{'\n'}A suggestion only. You decide.</small></pre>}
    </span>
  );
}

/** Video Production agent: turns a lesson's text into a script, then into a real video (animated scenes, captions and a voice) that plays here and downloads as a file. */
export function VideoScript() {
  const [f, setF] = useState({ title: '', ageBand: '7-12', text: '' });
  const [script, setScript] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() { setBusy(true); setError(''); setScript(''); try { setScript((await api<{ script: string }>('POST', '/assist/video', f)).script); } catch (e) { setError(errText(e)); } finally { setBusy(false); } }
  return (
    <Section title="🎬 Video script writer">
      <p style={{ marginTop: 0 }}>Paste a lesson and get a script, then a real video: animated scenes, captions and a voice. Play it here, or make a video file to download.</p>
      <Msg error={error} />
      <label>Title <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>{' '}
      <label>Age <select value={f.ageBand} onChange={(e) => setF({ ...f, ageBand: e.target.value })}><option>7-12</option><option>13-17</option><option>adult</option></select></label>
      <textarea rows={5} style={{ width: '100%' }} placeholder="Lesson text (at least 20 characters)" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} data-testid="video-text" />
      <button onClick={go} disabled={busy || f.title.length < 3 || f.text.length < 20} data-testid="video-go">{busy ? 'Writing…' : 'Write script and video'}</button>
      {script && <><VideoStudio script={script} title={f.title} ageBand={f.ageBand} /><details><summary>Read the script</summary><pre data-testid="video-script" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{script}</pre></details></>}
    </Section>
  );
}

interface Invoice { id: string; number: string; school: string; periodStart: string; periodEnd: string; learners: number; unitPriceMinor: number; amountMinor: number; currency: string; status: string; note?: string }
const money = (m: number, c: string) => `${c} ${(m / 100).toFixed(2)}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** Opens a clean invoice page to print or save as PDF. */
export function printInvoice(i: Invoice, from = 'desloop Academy by Destech Solutions') {
  const w = window.open('', '_blank'); if (!w) return;
  w.document.write(`<!doctype html><title>${esc(i.number)}</title><body style="font-family:sans-serif;max-width:640px;margin:40px auto"><h1>Invoice ${esc(i.number)}</h1><p>From: ${esc(from)}<br>To: ${esc(i.school)}<br>Period: ${i.periodStart} to ${i.periodEnd}<br>Status: ${esc(i.status)}</p><table border="1" cellpadding="8" style="border-collapse:collapse;width:100%"><tr><th align="left">Description</th><th>Learners</th><th>Price each</th><th>Amount</th></tr><tr><td>desloop Academy access${i.note ? ` · ${esc(i.note)}` : ''}</td><td align="center">${i.learners}</td><td align="right">${money(i.unitPriceMinor, i.currency)}</td><td align="right">${money(i.amountMinor, i.currency)}</td></tr></table><p><b>Total: ${money(i.amountMinor, i.currency)}</b></p></body>`);
  w.document.close(); w.print();
}

/** School invoices (issued from the number of active learners) and aggregated data exports. */
export function BillingAndExports() {
  const [schools, setSchools] = useState<{ id: string; name: string; learners: number }[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [sets, setSets] = useState<{ key: string; what: string }[]>([]);
  const [f, setF] = useState({ schoolId: '', price: '', start: '', end: '', note: '' });
  const [error, setError] = useState(''); const [ok, setOk] = useState('');
  async function load() { setError(''); try { const [s, i, d] = await Promise.all([api<any>('GET', '/admin/invoices/schools'), api<any>('GET', '/admin/invoices'), api<any>('GET', '/admin/exports')]); setSchools(s.schools); setInvoices(i.invoices); setSets(d.datasets); } catch (e) { setError(errText(e)); } }
  async function issue() { setError(''); setOk(''); try { const r = await api<Invoice>('POST', '/admin/invoices', { schoolId: f.schoolId, unitPriceMinor: Math.round(Number(f.price) * 100), periodStart: f.start, periodEnd: f.end, ...(f.note ? { note: f.note } : {}) }); setOk(`Issued ${r.number}.`); await load(); } catch (e) { setError(errText(e)); } }
  async function mark(id: string, to: 'paid' | 'void') { setError(''); try { await api('POST', `/admin/invoices/${id}/${to}`, {}); await load(); } catch (e) { setError(errText(e)); } }
  async function download(key: string) {
    setError(''); try { const r = await api<{ csv: string }>('GET', `/admin/exports/${key}?format=csv`); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv' })); a.download = `${key}.csv`; a.click(); } catch (e) { setError(errText(e)); }
  }
  return (
    <Section title="🧾 School invoices and data exports">
      <button onClick={load} data-testid="billing-load">{schools.length || invoices.length || sets.length ? 'Refresh' : 'Open'}</button>
      <Msg error={error} ok={ok} />
      {sets.length > 0 && <>
        <h4>Invoice a school</h4>
        <p className="note">The learner count is taken from active learners in the school&apos;s classes. You choose the price each time.</p>
        <select value={f.schoolId} onChange={(e) => setF({ ...f, schoolId: e.target.value })} data-testid="inv-school"><option value="">Choose a school</option>{schools.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.learners} learners)</option>)}</select>{' '}
        <input type="number" min="0" step="0.01" placeholder="Price per learner" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} data-testid="inv-price" />{' '}
        <input type="date" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} data-testid="inv-start" /> <input type="date" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} data-testid="inv-end" />{' '}
        <input placeholder="Note (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />{' '}
        <button disabled={!f.schoolId || f.price === '' || !f.start || !f.end} onClick={issue} data-testid="inv-issue">Issue invoice</button>
        <ul data-testid="inv-list">{invoices.map((i) => <li key={i.id}><b>{i.number}</b> · {i.school} · {i.learners} × {money(i.unitPriceMinor, i.currency)} = {money(i.amountMinor, i.currency)} · {i.status}{' '}
          <button className="ghost small" onClick={() => printInvoice(i)}>Print</button>
          {i.status === 'issued' && <> <button className="ghost small" onClick={() => mark(i.id, 'paid')}>Mark paid</button> <button className="ghost small" onClick={() => mark(i.id, 'void')}>Void</button></>}</li>)}</ul>
        <h4>Download data (totals only, no names or emails)</h4>
        <ul>{sets.map((d) => <li key={d.key}>{d.what} <button className="ghost small" onClick={() => download(d.key)}>CSV</button></li>)}</ul>
      </>}
    </Section>
  );
}

/** Certification exams: create from a course's quiz questions, set fee and pass mark, switch on or off. */
export function ExamAdmin() {
  const [exams, setExams] = useState<any[]>([]);
  const [f, setF] = useState({ id: '', title: '', courseId: 'web-start', questions: '10', minutes: '45', pass: '70', fee: '0' });
  const [error, setError] = useState(''); const [ok, setOk] = useState('');
  async function load() { try { setExams((await api<any>('GET', '/admin/exams')).exams); } catch (e) { setError(errText(e)); } }
  async function create() { setError(''); setOk(''); try { const r = await api<any>('POST', '/admin/exams', { id: f.id, title: f.title, courseId: f.courseId, questions: Number(f.questions), minutes: Number(f.minutes), passPercent: Number(f.pass), feeMinor: Math.round(Number(f.fee) * 100) }); setOk(`Created. The course has ${r.poolSize} quiz questions to draw from.`); await load(); } catch (e) { setError(errText(e)); } }
  async function toggle(id: string, active: boolean) { try { await api('PUT', `/admin/exams/${id}`, { active }); await load(); } catch (e) { setError(errText(e)); } }
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <Section title="📝 Certification exams">
      <p style={{ marginTop: 0 }}>Questions come from the quiz steps of a course and are graded on the server. Learners must finish the course first. A pass issues a certificate.</p>
      <button onClick={load} data-testid="exam-admin-load">{exams.length ? 'Refresh' : 'Open'}</button>
      <Msg error={error} ok={ok} />
      <div><input placeholder="id (web-basics)" value={f.id} onChange={set('id')} data-testid="ex-id" /> <input placeholder="Title" value={f.title} onChange={set('title')} data-testid="ex-title" /> <input placeholder="Course id" value={f.courseId} onChange={set('courseId')} /></div>
      <div>Questions <input type="number" value={f.questions} onChange={set('questions')} style={{ width: 70 }} /> Minutes <input type="number" value={f.minutes} onChange={set('minutes')} style={{ width: 70 }} /> Pass % <input type="number" value={f.pass} onChange={set('pass')} style={{ width: 70 }} /> Fee <input type="number" min="0" step="0.01" value={f.fee} onChange={set('fee')} style={{ width: 90 }} /> <button onClick={create} disabled={!f.id || f.title.length < 3} data-testid="ex-create">Create exam</button></div>
      <ul>{exams.map((x) => <li key={x.id}><b>{x.title}</b> ({x.id}) · {x.questions} questions · {x.passPercent}% · {(x.feeMinor / 100).toFixed(2)} {x.currency} · {x.sittings} sittings, {x.passes} passes · {x.active ? 'open' : 'closed'} <button className="ghost small" onClick={() => toggle(x.id, !x.active)}>{x.active ? 'Close' : 'Open'}</button></li>)}</ul>
    </Section>
  );
}
