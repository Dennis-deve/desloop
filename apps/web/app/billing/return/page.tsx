'use client';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { loadTokens } from '../../../lib/session';

type State = { kind: 'checking' } | { kind: 'done'; status: string; active: boolean; until: string | null } | { kind: 'error'; message: string };

/** Paystack sends the parent here after paying. We ask the server to confirm with Paystack; the URL itself proves nothing. */
export default function BillingReturn() {
  const [state, setState] = useState<State>({ kind: 'checking' });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reference = params.get('reference') ?? params.get('trxref');
    if (!reference) { setState({ kind: 'error', message: 'No payment reference was found in this address.' }); return; }
    if (!loadTokens()) { setState({ kind: 'error', message: 'Please sign in, then open this page again.' }); return; }
    let live = true;
    (async () => {
      // Give mobile money a moment: the wallet approval can take a few seconds to reach Paystack.
      for (let i = 0; i < 6 && live; i++) {
        try {
          // Marketplace purchases have their own references (mk_...) and their own check.
          const r = reference.startsWith('mk_')
            ? await api<{ status: string }>('GET', `/market/purchases/${encodeURIComponent(reference)}`).then((m) => ({ status: m.status === 'paid' ? 'succeeded' : m.status, active: m.status === 'paid', currentPeriodEnd: null }))
            : await api<{ status: string; active: boolean; currentPeriodEnd: string | null }>('POST', '/billing/verify', { reference });
          if (r.status !== 'pending' || i === 5) { if (live) setState({ kind: 'done', status: r.status, active: r.active, until: r.currentPeriodEnd }); return; }
        } catch (e) { if (live) setState({ kind: 'error', message: (e as Error).message }); return; }
        await new Promise((r) => setTimeout(r, 3000));
      }
    })();
    return () => { live = false; };
  }, []);

  return (
    <>
      <h1>Payment</h1>
      {state.kind === 'checking' && <p role="status" data-testid="billing-checking">Checking your payment…</p>}
      {state.kind === 'error' && <p role="alert">{state.message}</p>}
      {state.kind === 'done' && state.status === 'succeeded' && (
        <p role="status" data-testid="billing-success">Thank you! Your plan is active until {state.until ? new Date(state.until).toLocaleDateString() : 'later'}.</p>
      )}
      {state.kind === 'done' && state.status === 'failed' && <p role="alert" data-testid="billing-failed">The payment did not go through. You have not been charged. You can try again from your dashboard.</p>}
      {state.kind === 'done' && state.status === 'pending' && (
        <p role="status" data-testid="billing-pending">We have not received confirmation yet. If you approved the payment, your plan will activate in a few minutes. You can close this page.</p>
      )}
      <p><a href="/">Back to your dashboard</a></p>
    </>
  );
}
