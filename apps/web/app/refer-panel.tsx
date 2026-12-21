'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '../lib/api';
import { money } from './billing-section';

interface Me { code: string | null; invited: number; paying: number; totals: { currency: string; holding: number; payable: number; paid: number }[]; terms: { percent: number; months: number; holdDays: number; minPayoutMinor: number } }

export function ReferPanel() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [agree, setAgree] = useState(false);
  const [copied, setCopied] = useState(false);
  const load = useCallback(async () => { try { setMe(await api<Me>('GET', '/referrals/me')); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  const link = me?.code && typeof window !== 'undefined' ? `${window.location.origin}/signup?ref=${me.code}` : '';
  const t = me?.terms;

  return (
    <main data-testid="refer">
      <p><Link href="/">← Back</Link></p>
      <h1>💚 Earn by sharing desloop</h1>
      {error && <p role="alert" className="msg error">{error}</p>}
      {t && (
        <section className="card reallife">
          <h3>How it works</h3>
          <p style={{ margin: 0 }}>Share your link. When someone you invite signs up and pays for a plan, you earn <b>{t.percent}%</b> of each payment for their first <b>{t.months} payments</b>. Earnings are held for <b>{t.holdDays} days</b> in case of a refund, then paid out by the desloop team once you have at least <b>{money(t.minPayoutMinor, 'GHS')}</b>. You earn only on people you invite yourself. This is not a job and nothing is guaranteed. <Link href="/referral-terms">Read the full terms</Link>.</p>
        </section>
      )}
      {me && !me.code && (
        <section className="card">
          <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-testid="refer-agree" style={{ width: 24, minHeight: 24 }} />
            I am 18 or older and I agree to the <Link href="/referral-terms">terms</Link>, including being honest and saying I earn a commission.
          </label>
          <button disabled={!agree} onClick={async () => { try { setMe(await api<Me>('POST', '/referrals/join', { acceptTerms: true })); } catch (e) { setError((e as Error).message); } }} data-testid="refer-join">Get my link</button>
        </section>
      )}
      {me?.code && (
        <>
          <section className="card">
            <h3>Your link</h3>
            <code data-testid="refer-link" style={{ wordBreak: 'break-all' }}>{link}</code>
            <div><button className="ghost small" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { /* the link is on screen to copy */ } }}>{copied ? 'Copied' : 'Copy link'}</button></div>
            <p><small>When you share it, say that you earn a commission. Please do not send it to children.</small></p>
          </section>
          <section className="card">
            <h3>Your numbers</h3>
            <p data-testid="refer-stats">{me.invited} signed up · {me.paying} paying</p>
            {me.totals.length === 0 && <p>Nothing earned yet.</p>}
            {me.totals.map((x) => (
              <ul key={x.currency} style={{ listStyle: 'none', padding: 0 }}>
                <li>Holding for refunds: {money(x.holding, x.currency)}</li>
                <li>Ready to be paid: <b>{money(x.payable, x.currency)}</b></li>
                <li>Already paid: {money(x.paid, x.currency)}</li>
              </ul>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
