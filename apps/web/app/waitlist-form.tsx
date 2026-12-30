'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { BotCheck, resetBotCheck } from './bot-check';

type Mode = 'users' | 'team' | 'invest';
const ROLES = ['Business development and partnerships', 'Schools and community sales', 'Marketing and promotion', 'Operations and support', 'Curriculum and content lead', 'Something else'];
const CHEQUES = ['I would like to talk first', 'Under US$5,000', 'US$5,000 to 25,000', 'US$25,000 to 100,000', 'Over US$100,000'];

/** One form for the three public sign-up pages. The choices differ; the safety rules do not: consent is required and a hidden field catches robots. */
export function JoinForm({ mode }: { mode: Mode }) {
  const [kind, setKind] = useState(mode === 'users' ? 'parent' : mode === 'team' ? 'team' : 'investor');
  const [f, setF] = useState<Record<string, string>>({ country: 'Ghana' });
  const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [done, setDone] = useState(false); const [count, setCount] = useState<number | null>(null);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { if (mode === 'users') api('GET', '/waitlist/count').then((r) => setCount(r.count)).catch(() => undefined); }, [mode]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError('');
    if (!consent) { setError('Please tick the box so we may contact you.'); return; }
    setBusy(true);
    const details: Record<string, unknown> = {};
    if (mode === 'users' && kind === 'parent') { if (f.children) details.children = Number(f.children); if (f.ageBands) details.ageBands = f.ageBands; }
    if (mode === 'team') { details.role = f.role || ROLES[0]; if (f.skills) details.skills = f.skills; if (f.hours) details.hoursPerWeek = Number(f.hours); if (f.link) details.link = f.link; if (f.experience) details.experience = f.experience; }
    if (mode === 'invest') { details.cheque = f.cheque || CHEQUES[0]; if (f.howHeard) details.howHeard = f.howHeard; }
    const src = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('ref') ?? new URLSearchParams(window.location.search).get('utm_source') ?? undefined : undefined;
    try {
      await api('POST', '/waitlist', { kind, name: f.name, email: f.email, phone: f.phone, country: f.country, city: f.city, organisation: f.organisation, message: f.message, source: src?.slice(0, 80), consent: true, details, website: f.website });
      setDone(true);
    } catch (err) { setError((err as Error).message || 'Something went wrong. Please try again.'); } finally { setBusy(false); resetBotCheck(); }
  }

  if (done) return (
    <section className="card" data-testid="join-done" role="status">
      <h2 style={{ marginTop: 0 }}>🎉 Thank you, {f.name?.split(' ')[0]}!</h2>
      <p>{mode === 'users' ? 'You are on the list. We will email you before launch day, with your invitation.' : mode === 'team' ? 'We have your application. We read every one, and we will reply by email within about two weeks, whatever the answer is.' : 'We have your message. We will reply personally by email to arrange a conversation.'}</p>
      <p><a className="btn-link ghost" href="/">Back to the front page</a></p>
    </section>
  );

  return (
    <form className="card joinform" onSubmit={submit} data-testid="join-form" noValidate>
      {mode === 'users' && count !== null && count > 0 && <p className="eyebrow" data-testid="join-count">{count.toLocaleString()} {count === 1 ? 'person is' : 'people are'} already on the list</p>}
      {mode === 'users' && <label>I am joining as<select value={kind} onChange={(e) => setKind(e.target.value)} data-testid="join-kind"><option value="parent">A parent or guardian</option><option value="learner">An adult learner</option><option value="teacher">A teacher</option><option value="school">A school or learning centre</option></select></label>}
      {mode === 'invest' && <label>I would like to<select value={kind} onChange={(e) => setKind(e.target.value)} data-testid="join-kind"><option value="investor">Talk about investing or partnering</option><option value="ambassador">Promote desloop in my community</option></select></label>}
      <label>Full name<input value={f.name ?? ''} onChange={set('name')} autoComplete="name" required minLength={2} data-testid="join-name" /></label>
      <label>Email<input type="email" value={f.email ?? ''} onChange={set('email')} autoComplete="email" required data-testid="join-email" /></label>
      <label>Phone or WhatsApp (optional)<input type="tel" value={f.phone ?? ''} onChange={set('phone')} autoComplete="tel" /></label>
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <label style={{ flex: 1, minWidth: 160 }}>Country<input value={f.country ?? ''} onChange={set('country')} autoComplete="country-name" /></label>
        <label style={{ flex: 1, minWidth: 160 }}>Town or city<input value={f.city ?? ''} onChange={set('city')} autoComplete="address-level2" /></label>
      </div>
      {(kind === 'school' || kind === 'teacher' || mode === 'invest') && <label>{kind === 'school' ? 'School or centre name' : kind === 'teacher' ? 'School you teach at (optional)' : 'Organisation (optional)'}<input value={f.organisation ?? ''} onChange={set('organisation')} /></label>}
      {mode === 'users' && kind === 'parent' && <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <label style={{ flex: 1, minWidth: 160 }}>How many children?<input type="number" min={0} max={30} value={f.children ?? ''} onChange={set('children')} /></label>
        <label style={{ flex: 1, minWidth: 160 }}>Their ages (for example 8 and 13)<input value={f.ageBands ?? ''} onChange={set('ageBands')} maxLength={60} /></label>
      </div>}
      {mode === 'team' && <>
        <label>Where would you like to help?<select value={f.role ?? ROLES[0]} onChange={set('role')} data-testid="join-role">{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label>Your strongest skills<input value={f.skills ?? ''} onChange={set('skills')} maxLength={400} placeholder="Sales, teaching, social media, partnerships…" /></label>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <label style={{ flex: 1, minWidth: 160 }}>Hours a week you can give<input type="number" min={0} max={80} value={f.hours ?? ''} onChange={set('hours')} /></label>
          <label style={{ flex: 2, minWidth: 200 }}>LinkedIn or a page that shows your work<input value={f.link ?? ''} onChange={set('link')} maxLength={300} /></label>
        </div>
        <label>Your experience in a few lines<textarea rows={3} value={f.experience ?? ''} onChange={set('experience')} maxLength={600} /></label>
      </>}
      {mode === 'invest' && kind === 'investor' && <>
        <label>Rough size of what you have in mind (only to help us prepare)<select value={f.cheque ?? CHEQUES[0]} onChange={set('cheque')}>{CHEQUES.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label>How did you hear about desloop?<input value={f.howHeard ?? ''} onChange={set('howHeard')} maxLength={120} /></label>
      </>}
      <label>{mode === 'team' ? 'Why do you want to help build desloop?' : mode === 'invest' ? 'A few words about you and what you would like to discuss' : 'Anything you would like us to know? (optional)'}<textarea rows={4} value={f.message ?? ''} onChange={set('message')} maxLength={1500} data-testid="join-message" /></label>
      <label aria-hidden="true" style={{ position: 'absolute', left: '-9999px', height: 0, overflow: 'hidden' }}>Leave this empty<input tabIndex={-1} autoComplete="off" value={f.website ?? ''} onChange={set('website')} /></label>
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontWeight: 500 }}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ width: 22, height: 22, marginTop: 2 }} data-testid="join-consent" /><span>I agree that desloop Academy may keep these details and contact me about this. I can ask for them to be deleted at any time. <a href="/privacy">Privacy</a></span></label>
      {error && <p role="alert" className="msg error" data-testid="join-error">{error}</p>}
      <BotCheck />
      <button type="submit" disabled={busy} data-testid="join-submit">{busy ? 'Sending…' : mode === 'users' ? 'Put me on the list' : mode === 'team' ? 'Send my application' : 'Send my message'}</button>
    </form>
  );
}
