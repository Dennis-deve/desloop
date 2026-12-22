'use client';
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
