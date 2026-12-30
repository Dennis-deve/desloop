// The Cloudflare Turnstile token for the form being filled in. Empty when no site key is set (the check is then off).
let botToken = '';
export const setBotToken = (t: string | undefined): void => { botToken = t || ''; };
/** Headers that carry the human check on the calls the server protects (sign-up, sign-in, waitlist). */
export const botHeaders = (): Record<string, string> => (botToken ? { 'x-turnstile-token': botToken } : {});
export const TURNSTILE_SITE_KEY: string = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export type Role = 'student' | 'parent' | 'teacher' | 'school_admin' | 'platform_admin';

interface Tokens {
  accessToken: string;
  refreshToken: string;
  role?: Role;
  displayName?: string;
}

export const SESSION_STORAGE_KEY = 'desloop.session';
const KEY = SESSION_STORAGE_KEY;
// Detect sign-out/sign-in even if a session is replaced with identical tokens in this tab.
let sessionRevision = 0;

// Known trade-off: tokens live in localStorage because offline use needs them without a server round trip.
// This is exposed to XSS, so keep the CSP strict and avoid dangerouslySetInnerHTML.
export function loadTokens(): Tokens | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

export function saveTokens(t: Tokens | null) {
  sessionRevision++;
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the learner will sign in again next time */
  }
}

function expiresSoon(jwt: string, marginSeconds = 30): boolean {
  try {
    const payload = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp !== 'number' || payload.exp * 1000 - Date.now() < marginSeconds * 1000;
  } catch {
    return true;
  }
}

let refreshing: { revision: number; accessToken: string; refreshToken: string; promise: Promise<Tokens | null> } | null = null;

function isCurrentSession(current: Tokens, revision: number): boolean {
  const saved = loadTokens();
  return sessionRevision === revision && saved?.accessToken === current.accessToken && saved?.refreshToken === current.refreshToken;
}

async function refresh(current: Tokens, revision: number): Promise<Tokens | null> {
  // Single-use refresh tokens must not be sent twice by overlapping requests in this tab.
  if (refreshing?.revision === revision && refreshing.accessToken === current.accessToken && refreshing.refreshToken === current.refreshToken) {
    return refreshing.promise;
  }
  const performRefresh = async () => {
    // Another tab may have refreshed or replaced this session while we waited.
    // Never send a refresh token after that: reuse revokes the whole token family.
    if (!isCurrentSession(current, revision)) return null;
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: current.refreshToken }),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 401) {
      if (isCurrentSession(current, revision)) saveTokens(null);
      return null;
    }
    if (!res.ok) throw new Error('refresh failed');
    const body = (await res.json()) as Tokens;
    // A late response must not restore a signed-out session or overwrite a newer account.
    if (!isCurrentSession(current, revision)) return null;
    const next = { accessToken: body.accessToken, refreshToken: body.refreshToken, role: current.role, displayName: current.displayName };
    saveTokens(next);
    return next;
  };
  // Web Locks serializes rotation across tabs on browsers that support it. Without it,
  // the existing same-tab single flight still applies, but cross-tab races remain.
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  const promise: Promise<Tokens | null> = (async () => locks
    ? await locks.request('desloop-session-refresh-v1', { mode: 'exclusive' }, performRefresh)
    : await performRefresh())();
  const operation = { revision, accessToken: current.accessToken, refreshToken: current.refreshToken, promise };
  refreshing = operation;
  try {
    return await promise;
  } finally {
    if (refreshing === operation) refreshing = null;
  }
}

/** Returns a usable access token, refreshing it first when needed. Empty string means "signed out". */
export async function getAccessToken(): Promise<string> {
  const tokens = loadTokens();
  if (!tokens) return '';
  if (!expiresSoon(tokens.accessToken)) return tokens.accessToken;
  const revision = sessionRevision;
  try {
    const next = await refresh(tokens, revision);
    const saved = loadTokens();
    return next && saved?.accessToken === next.accessToken && saved?.refreshToken === next.refreshToken ? next.accessToken : '';
  } catch {
    // Only return the old token while it still belongs to the current session.
    return isCurrentSession(tokens, revision) ? tokens.accessToken : '';
  }
}

export type LoginResult = { ok: true } | { ok: false; message: string; mfaToken?: string };

export async function login(identifier: string, password: string): Promise<LoginResult> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...botHeaders() },
      body: JSON.stringify({ identifier, password }),
    });
  } catch {
    return { ok: false, message: 'You are offline. Connect once to sign in.' };
  }
  if (!res.ok) return { ok: false, message: res.status === 429 ? 'Too many tries. Wait a few minutes.' : 'Wrong username or password.' };
  const body = (await res.json()) as Tokens & { user: { role: Role; displayName: string }; mfaRequired?: boolean; mfaToken?: string };
  // Two-step sign-in: the password was right, now ask for the code from the authenticator app.
  if (body.mfaRequired && body.mfaToken) return { ok: false, message: 'Enter the 6-digit code from your authenticator app.', mfaToken: body.mfaToken };
  saveTokens({ accessToken: body.accessToken, refreshToken: body.refreshToken, role: body.user.role, displayName: body.user.displayName });
  return { ok: true };
}

export async function completeMfa(mfaToken: string, code: string): Promise<LoginResult> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/mfa`, { method: 'POST', headers: { 'content-type': 'application/json', ...botHeaders() }, body: JSON.stringify({ mfaToken, code }) });
  } catch {
    return { ok: false, message: 'You are offline. Connect once to sign in.' };
  }
  if (!res.ok) return { ok: false, message: res.status === 429 ? 'Too many tries. Wait a few minutes.' : 'That code is not right. Try the newest one, or a recovery code.' };
  const body = (await res.json()) as Tokens & { user: { role: Role; displayName: string } };
  saveTokens({ accessToken: body.accessToken, refreshToken: body.refreshToken, role: body.user.role, displayName: body.user.displayName });
  return { ok: true };
}

export function logout() {
  saveTokens(null);
}

export async function register(email: string, password: string, displayName: string, role: 'parent' | 'teacher' | 'school_admin' | 'adult_learner', referralCode?: string, username?: string, phone?: string): Promise<{ ok: true } | { ok: false; message: string }> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...botHeaders() },
      body: JSON.stringify({ email, username, phone, password, displayName, role, ...(role === 'adult_learner' ? { confirmAdult: true } : {}), ...(referralCode ? { referralCode } : {}) }),
    });
  } catch {
    return { ok: false, message: 'You are offline. Connect to create an account.' };
  }
  if (res.status === 429) return { ok: false, message: 'Too many tries. Wait a few minutes.' };
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { message?: string; issues?: { message: string }[] };
    return { ok: false, message: res.status === 409 ? (j.message ?? 'That email or username is already used. Try signing in instead.') : (j.issues?.[0]?.message ?? 'Could not create that account. Check the details, or try signing in instead.') };
  }
  const body = (await res.json()) as Tokens & { user: { role: Role; displayName: string } };
  saveTokens({ accessToken: body.accessToken, refreshToken: body.refreshToken, role: body.user.role, displayName: body.user.displayName });
  return { ok: true };
}
