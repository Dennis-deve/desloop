'use client';
import { AssistButton } from './founder-tools';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useModules } from '../lib/modules';
import { Marketplace, Ventures } from './community';
import { money } from './billing-section';
import { Section } from './shell';

const err = (e: unknown) => (e as Error).message ?? 'Something went wrong.';

/** What a platform admin has to look at: posts, sellers, listings and mentors. Nothing here goes live without a person. */
export function ReviewPanel() {
  const mods = useModules();
  const [q, setQ] = useState<{ posts: any[]; sellers: any[]; listings: any[]; mentors: any[]; payouts: any[]; minPayout: number }>({ posts: [], sellers: [], listings: [], mentors: [], payouts: [], minPayout: 0 });
  const [error, setError] = useState('');
  const [soc, mk, vn, rf] = [mods.has('social'), mods.has('marketplace'), mods.has('ventures'), mods.has('referrals')]; // booleans: `mods` itself is new every render

  const load = useCallback(async () => {
    try {
      const [p, m, v, r] = await Promise.all([
        soc ? api('GET', '/social/moderation') : { items: [] },
        mk ? api('GET', '/market/review') : { sellers: [], listings: [] },
        vn ? api('GET', '/ventures/review') : { mentors: [] },
        rf ? api('GET', '/referrals/ledger') : { referrers: [], minPayoutMinor: 0 },
      ]);
      setQ({ posts: p.items, sellers: m.sellers, listings: m.listings, mentors: v.mentors, payouts: r.referrers.filter((x: any) => x.payable >= r.minPayoutMinor && x.payable > 0), minPayout: r.minPayoutMinor });
      setError('');
    } catch (e) { setError(err(e)); }
  }, [soc, mk, vn, rf]);
  useEffect(() => { void load(); }, [load]);
  const act = (method: 'POST', path: string, body?: unknown) => async () => { try { await api(method, path, body); await load(); } catch (e) { setError(err(e)); } };

  if (!soc && !mk && !vn && !rf) return null;
  const total = q.posts.length + q.sellers.length + q.listings.length + q.mentors.length + q.payouts.length;
  return (
    <Section title={`🛡️ Review queue (${total})`}>
      {error && <p role="alert" className="msg error">{error}</p>}
      {total === 0 && <p style={{ margin: 0 }} data-testid="review-empty">Nothing is waiting.</p>}
      {q.posts.length > 0 && <h3>Posts</h3>}
      <ul data-testid="review-posts">{q.posts.map((p) => (
        <li key={p.id}><b>{p.band}</b> · {p.community}: “{p.body}” {p.reports > 0 && <b>({p.reports} reports: {p.reasons})</b>}{' '}
          <button className="ghost small" onClick={act('POST', `/social/moderation/${p.id}/approve`)} data-testid="post-approve">Approve</button>{' '}
          <button className="ghost small" onClick={act('POST', `/social/moderation/${p.id}/remove`)} data-testid="post-remove">Remove</button>{' '}
          <AssistButton path={`/assist/community/${p.id}`} /></li>
      ))}</ul>
      {q.sellers.length > 0 && <h3>Sellers to verify</h3>}
      <ul>{q.sellers.map((s) => (
        <li key={s.userId}>{s.legalName} <small>(check their identity before approving)</small>{' '}
          <button className="ghost small" onClick={act('POST', `/market/review/sellers/${s.userId}`, { ok: true })} data-testid="seller-verify">Verify</button>{' '}
          <button className="ghost small" onClick={act('POST', `/market/review/sellers/${s.userId}`, { ok: false })}>Reject</button></li>
      ))}</ul>
      {q.listings.length > 0 && <h3>Listings</h3>}
      <ul>{q.listings.map((l) => (
        <li key={l.id}><b>{l.title}</b> by {l.seller}, {l.priceMinor === 0 ? 'free' : `${(l.priceMinor / 100).toFixed(2)}`}, {l.licence}<br /><small>{l.description}</small>
          <details><summary>Files</summary>{Object.entries(l.files as Record<string, string>).map(([n, t]) => <pre key={n} style={{ whiteSpace: 'pre-wrap', maxHeight: 200, overflow: 'auto' }}>{n}{'\n'}{t}</pre>)}</details>
          <button className="ghost small" onClick={act('POST', `/market/review/listings/${l.id}/approve`)} data-testid="listing-approve">Approve</button>{' '}
          <button className="ghost small" onClick={act('POST', `/market/review/listings/${l.id}/reject`, { note: 'Not approved' })}>Reject</button>{' '}
          <AssistButton path={`/assist/listing-review/${l.id}`} /></li>
      ))}</ul>
      {q.mentors.length > 0 && <h3>Mentors to vet</h3>}
      <ul>{q.mentors.map((m) => (
        <li key={m.userId}>{m.name}: {m.expertise} <small>(conflicts: {m.conflicts})</small>{' '}
          <button className="ghost small" onClick={act('POST', `/ventures/review/${m.userId}`, { ok: true })} data-testid="mentor-vet">Vet</button>{' '}
          <button className="ghost small" onClick={act('POST', `/ventures/review/${m.userId}`, { ok: false })}>Reject</button></li>
      ))}</ul>
      {q.payouts.length > 0 && <h3>Referral payouts due</h3>}
      <ul data-testid="review-payouts">{q.payouts.map((x) => (
        <li key={x.referrerId + x.currency}>{x.name} ({x.email}): <b>{money(x.payable, x.currency)}</b>{' '}
          <small>Pay them by mobile money or bank first, then record it here.</small>{' '}
          <button className="ghost small" onClick={act('POST', `/referrals/ledger/${x.referrerId}/pay`, { currency: x.currency, note: 'Recorded in the app' })} data-testid="payout-record">I paid this</button></li>
      ))}</ul>
    </Section>
  );
}

/** Marketplace and Ventures for parents and teachers, who are adults too. */
export function GrowLinks() {
  const mods = useModules();
  const [open, setOpen] = useState<'market' | 'ventures' | null>(null);
  if (!['marketplace', 'ventures', 'referrals', 'clubs', 'investors', 'talent', 'market-agents'].some((k) => mods.has(k))) return null;
  if (open === 'market') return <Marketplace onExit={() => setOpen(null)} />;
  if (open === 'ventures') return <Ventures onExit={() => setOpen(null)} />;
  return (
    <Section title="🌱 For you">
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {mods.has('marketplace') && <button className="ghost" onClick={() => setOpen('market')} data-testid="open-market">🛒 Marketplace</button>}
        {mods.has('ventures') && <button className="ghost" onClick={() => setOpen('ventures')} data-testid="open-ventures">🌱 Ventures</button>}
        {mods.has('referrals') && <a className="btn-link ghost" href="/refer" data-testid="open-refer">💚 Earn by sharing</a>}
        {mods.has('clubs') && <a className="btn-link ghost" href="/clubs" data-testid="open-clubs">👥 Clubs</a>}
        {mods.has('market-agents') && <a className="btn-link ghost" href="/agents" data-testid="open-agents">🤖 AI agents</a>}
        {mods.has('investors') && <a className="btn-link ghost" href="/investors" data-testid="open-investors">🤝 Investors</a>}
        {mods.has('talent') && <a className="btn-link ghost" href="/talent" data-testid="open-talent">💼 Talent</a>}
      </div>
    </Section>
  );
}

/** A parent decides, for each child, whether desloop Social is available at all. */
export function SocialConsent() {
  const mods = useModules();
  const [kids, setKids] = useState<any[]>([]);
  const [error, setError] = useState('');
  const on = mods.has('social');
  const load = useCallback(async () => { try { setKids((await api('GET', '/social/children')).children); } catch (e) { setError(err(e)); } }, []);
  useEffect(() => { if (on) void load(); }, [on, load]);
  if (!on || kids.length === 0) return null;
  return (
    <Section title="👋 desloop Social">
      <p style={{ marginTop: 0 }}>Social is off for your children until you switch it on. They only meet people in their own age group, there are no private messages, children aged 7 to 12 can only post from a fixed list, and teens' posts are checked by a person first.</p>
      {error && <p role="alert" className="msg error">{error}</p>}
      <ul style={{ listStyle: 'none', padding: 0 }}>{kids.map((k) => (
        <li key={k.id} className="row between" data-testid={`social-${k.displayName}`}>
          <span><b>{k.displayName}</b> <small>{k.postsThisWeek} posts this week</small></span>
          <button className={k.enabled ? '' : 'ghost'} aria-pressed={k.enabled} onClick={async () => { try { await api('PUT', `/social/children/${k.id}`, { enabled: !k.enabled }); await load(); } catch (e) { setError(err(e)); } }} data-testid="social-toggle">{k.enabled ? 'On' : 'Off'}</button>
        </li>
      ))}</ul>
    </Section>
  );
}
