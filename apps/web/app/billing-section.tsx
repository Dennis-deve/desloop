'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Section } from './shell';

interface Plan { id: string; name: string; description?: string; amountMinor: number; currency: string; intervalDays: number }
interface Status { active: boolean; planId: string | null; currentPeriodEnd: string | null; payments: { reference: string; status: string; amountMinor: number; currency: string; createdAt: string }[] }

export const money = (minor: number, currency: string) => `${currency} ${(minor / 100).toFixed(2)}`;

export function BillingSection({ setError }: { setError: (s: string) => void }) {
  const [plans, setPlans] = useState<{ enabled: boolean; plans: Plan[] } | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([api<{ enabled: boolean; plans: Plan[] }>('GET', '/billing/plans'), api<Status>('GET', '/billing/status')]);
      setPlans(p); setStatus(s);
    } catch (e) { setError((e as Error).message); }
  }, [setError]);
  useEffect(() => { void load(); }, [load]);

  async function subscribe(planId: string) {
    setBusy(planId); setError('');
    try {
      const r = await api<{ authorizationUrl: string }>('POST', '/billing/checkout', { planId });
      window.location.href = r.authorizationUrl; // Paystack's page: mobile money or card
    } catch (e) { setError((e as Error).message); setBusy(''); }
  }

  if (!plans || !status) return null;
  if (!plans.enabled && !status.active) return null; // payments not switched on yet: show nothing rather than a dead button

  return (
    <Section title="Your plan">
      {status.active ? (
        <p data-testid="plan-active">Active until <strong>{new Date(status.currentPeriodEnd!).toLocaleDateString()}</strong>. It covers all your children.</p>
      ) : (
        <p data-testid="plan-inactive">You do not have an active plan.</p>
      )}
      {plans.enabled && plans.plans.map((p) => (
        <div key={p.id} style={{ borderTop: '2px solid var(--line)', paddingTop: 10, marginTop: 10 }}>
          <strong>{p.name}</strong> · {money(p.amountMinor, p.currency)} for {p.intervalDays} days
          {p.description && <div><small>{p.description}</small></div>}
          <button onClick={() => subscribe(p.id)} disabled={!!busy} data-testid={`subscribe-${p.id}`} style={{ marginTop: 8 }}>
            {busy === p.id ? 'Opening payment page…' : status.active ? 'Add another period' : 'Subscribe'}
          </button>
        </div>
      ))}
      {plans.enabled && <p><small>You pay on Paystack's secure page with mobile money or card. desloop never sees your card or wallet details.</small></p>}
      {status.payments.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary>Recent payments</summary>
          <ul>{status.payments.map((p) => <li key={p.reference}>{new Date(p.createdAt).toLocaleDateString()}: {money(p.amountMinor, p.currency)} ({p.status})</li>)}</ul>
        </details>
      )}
    </Section>
  );
}
