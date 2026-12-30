'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { completeMfa, loadTokens, login, register } from '../lib/session';
import { homePath } from '../lib/nav';
import { Logo } from './logo';
import { API_URL } from '../lib/session';
import { useT } from './use-t';
import { BotCheck, resetBotCheck } from './bot-check';

/** Sign in with Google, Microsoft or Apple. Only the ones the site owner has set up appear. Adults and parents only. */
export function SsoButtons({ adultConfirmed }: { adultConfirmed: boolean }) {
  const t = useT();
  const [providers, setProviders] = useState<{ key: string; label: string }[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => { fetch(`${API_URL}/auth/sso/providers`).then((r) => r.json()).then((j) => setProviders(j.providers ?? [])).catch(() => undefined); }, []);
  if (!providers.length) return null;
  return (
    <div className="sso-row" data-testid="sso-buttons">
      <small style={{ textAlign: 'center' }}>{t('signin.or')}</small>
      {providers.map((p) => (
        <button key={p.key} type="button" className="ghost" data-testid={`sso-${p.key}`} onClick={async () => {
          try {
            const r = await fetch(`${API_URL}/auth/sso/${p.key}/start${adultConfirmed ? '?adult=1' : ''}`);
            const j = await r.json();
            if (!r.ok || !j.url) throw new Error();
            window.location.href = j.url;
          } catch { setErr('That sign-in is not available right now.'); }
        }}>{p.label}</button>
      ))}
      {err && <p role="alert" className="msg error">{err}</p>}
    </div>
  );
}

function useLeaveIfSignedIn() {
  const router = useRouter();
  useEffect(() => { const r = loadTokens()?.role; if (r) router.replace(homePath(r)); }, [router]);
}

export function SignInForm() {
  useLeaveIfSignedIn();
  const t = useT();
  const [adult18, setAdult18] = useState(false);
  const router = useRouter();
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [code, setCode] = useState('');
  return (
    <main className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
      <Link href="/" aria-label="desloop home"><Logo height={36} /></Link>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const r = mfaToken ? await completeMfa(mfaToken, code.trim()) : await login(id.trim(), pw);
          setBusy(false); resetBotCheck();
          if (r.ok) router.replace(homePath(loadTokens()?.role));
          else { setError(r.message); if (r.mfaToken) setMfaToken(r.mfaToken); }
        }}
        style={{ display: 'grid', gap: 12 }}
      >
        <h1 style={{ margin: '12px 0 0', fontSize: '1.6rem' }}>{t('signin.title')}</h1>
        <label>{t('signin.id')}<input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" required /></label>
        <label>{t('signin.pw')}<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required /></label>
        {mfaToken && <label>Code from your authenticator app (or a recovery code)<input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required data-testid="mfa-code" /></label>}
        {error && <p role="alert" className="msg error">{error}</p>}
        <BotCheck />
        <button disabled={busy}>{busy ? t('signin.busy') : mfaToken ? 'Check code' : t('signin.go')}</button>
      </form>
      <SsoButtons adultConfirmed={adult18} />
      <label className="row" style={{ gap: 8, fontSize: '.85rem' }}><input type="checkbox" checked={adult18} onChange={(e) => setAdult18(e.target.checked)} data-testid="sso-adult" style={{ width: 'auto' }} />{t('signin.adult')}</label>
      <p>New here? Parents, teachers, schools and adult learners can <Link href="/signup" data-testid="to-signup">create an account</Link>. Children sign in with the username their parent made for them.</p>
    </main>
  );
}

export function SignUpForm() {
  useLeaveIfSignedIn();
  const router = useRouter();
  const params = useSearchParams();
  const [role, setRole] = useState<'parent' | 'teacher' | 'school_admin' | 'adult_learner'>('parent');
  const [confirm18, setConfirm18] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState('');
  // A referral link remembers who shared it, even if the person browses a little before signing up.
  useEffect(() => {
    const fromUrl = (params.get('ref') ?? '').trim().toUpperCase();
    try {
      if (fromUrl) localStorage.setItem('desloop.ref', fromUrl);
      setRef(fromUrl || localStorage.getItem('desloop.ref') || '');
    } catch { setRef(fromUrl); }
  }, [params]);
  return (
    <main className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
      <Link href="/" aria-label="desloop home"><Logo height={36} /></Link>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const r = await register(email.trim(), pw, name.trim(), role, ref || undefined, username.trim(), phone.trim());
          setBusy(false); resetBotCheck();
          if (r.ok) { try { localStorage.removeItem('desloop.ref'); } catch { /* ignore */ } router.replace(homePath(loadTokens()?.role)); }
          else setError(r.message);
        }}
        style={{ display: 'grid', gap: 12 }}
      >
        <h1 style={{ margin: '12px 0 0', fontSize: '1.6rem' }}>Create an account</h1>
        {ref && <p className="msg info" data-testid="ref-note">You were invited by a friend (code {ref}).</p>}
        <label>I am a
          <select value={role} onChange={(e) => setRole(e.target.value as typeof role)} data-testid="role-select">
            <option value="parent">Parent or guardian</option>
            <option value="teacher">Teacher</option>
            <option value="school_admin">School administrator</option>
            <option value="adult_learner">Adult learner (18 or older)</option>
          </select>
        </label>
        <p style={{ margin: 0 }}><small>By creating an account you agree to the <a href="/terms">terms</a> and the <a href="/privacy">privacy policy</a>.</small></p>
        {role === 'adult_learner' && <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}><input type="checkbox" checked={confirm18} onChange={(e) => setConfirm18(e.target.checked)} data-testid="confirm-adult" style={{ width: 24, minHeight: 24 }} /> I confirm that I am 18 years old or older</label>}
        <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></label>
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required minLength={3} maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,29}" title="3 to 30 letters, numbers, dots, dashes or underscores" data-testid="reg-username" /></label>
        <label>Phone number<input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" required placeholder="024 123 4567 or +233 24 123 4567" data-testid="reg-phone" /></label>
        <small style={{ marginTop: -6 }}>We text a code to confirm it. Your phone and email are only used to send you messages from desloop, such as sign-in alerts. You can sign in with your username, email or phone.</small>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
        <label>Password (at least 10 characters)<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" minLength={10} required /></label>
        {error && <p role="alert" className="msg error">{error}</p>}
        <BotCheck />
        <button disabled={busy || (role === 'adult_learner' && !confirm18)}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
      <p>Already have an account? <Link href="/signin">Sign in</Link></p>
    </main>
  );
}
