'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { API_URL, loadTokens, saveTokens, type Role } from '../lib/session';
import { homePath } from '../lib/nav';

const MESSAGES: Record<string, string> = {
  cancelled: 'The sign-in was cancelled.',
  expired: 'That sign-in took too long. Please try again.',
  adult_required: 'To create an account this way you must tick that you are 18 or older. Children get their account from a parent.',
  not_allowed: 'This account signs in another way. Children use the username their parent made, and staff use their password and code.',
  email_in_use: 'An account with this email already exists. Sign in with your password once; then you can use this button.',
};

/** The provider sends the browser here with a one-time code in the address after the #. It is swapped for a session and removed from the address at once. */
export function SsoReturn() {
  const router = useRouter();
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    window.history.replaceState(null, '', window.location.pathname); // never leave the code in the address bar or history
    const err = h.get('error'), code = h.get('code');
    if (err || !code) { setMsg(MESSAGES[err ?? ''] ?? 'That sign-in did not work. Please try again.'); return; }
    fetch(`${API_URL}/auth/sso/finish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const b = (await r.json()) as { accessToken: string; refreshToken: string; user: { role: Role; displayName: string } };
        saveTokens({ accessToken: b.accessToken, refreshToken: b.refreshToken, role: b.user.role, displayName: b.user.displayName });
        router.replace(homePath(loadTokens()?.role));
      })
      .catch(() => setMsg('That sign-in link has expired. Please try again.'));
  }, [router]);
  return (
    <main className="card" style={{ maxWidth: 520, margin: '40px auto' }} data-testid="sso-return">
      {msg ? <><p role="alert" className="msg error">{msg}</p><Link className="btn-link" href="/signin">Back to sign in</Link></> : <p>Signing you in…</p>}
    </main>
  );
}
