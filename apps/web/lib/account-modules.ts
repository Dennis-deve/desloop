import { accessTokenClaims } from './account-subject.ts';

type ModuleStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const PREFIX = 'desloop.modules.v2.';
const MODULE_KEY = /^[a-z][a-z0-9-]{0,79}$/;

/** Namespace cached visibility by both account and role. Decoding is not authorization. */
export function moduleCacheName(token: string): string | null {
  const claims = accessTokenClaims(token);
  return claims?.role ? `${PREFIX}${claims.subject}.${claims.role}` : null;
}

/** Only the API's always-on core branches are available before an account-specific answer. */
export function defaultModules(token: string): string[] {
  const role = accessTokenClaims(token)?.role;
  return role === 'student' ? ['learn'] : role === 'parent' ? ['parents'] : [];
}

function validKeys(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 200 && value.every((key) => typeof key === 'string' && MODULE_KEY.test(key));
}

/** Ignore the unowned legacy shared cache rather than assigning it to a user. */
export function cachedAccountModules(token: string, storage: ModuleStorage | null): string[] | null {
  const key = moduleCacheName(token);
  if (!key || !storage) return null;
  try {
    const raw = storage.getItem(key);
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    return validKeys(value) ? [...new Set(value)] : null;
  } catch { return null; }
}

/** Fetch with the given token and discard a response after the account or role changes. */
export async function refreshAccountModules(
  token: string,
  currentToken: () => string,
  request: (token: string) => Promise<Response>,
  isCurrent: () => boolean,
  storage: ModuleStorage | null,
  publish: (keys: string[], known: boolean) => void,
): Promise<void> {
  const key = moduleCacheName(token);
  if (!key) return;
  // The role can change on refresh or a new session can start for the same account.
  // Never apply a response for a token that is no longer current.
  const stillCurrent = () => isCurrent() && currentToken() === token;
  const failClosed = () => {
    if (!stillCurrent()) return;
    try { storage?.removeItem(key); } catch { /* ignore unavailable storage */ }
    publish([], false);
  };
  try {
    const res = await request(token);
    if (!stillCurrent()) return;
    if (!res.ok) {
      if (res.status !== 408 && res.status !== 429 && res.status < 500) failClosed();
      return; // network/transient failures retain this account's cache
    }
    let body: unknown;
    try { body = await res.json(); } catch { failClosed(); return; }
    if (!stillCurrent()) return;
    if (!Array.isArray(body) || body.some((item) => !item || typeof item !== 'object' || !('key' in item))) {
      failClosed();
      return;
    }
    const keys: unknown = body.map((item) => item.key);
    if (!validKeys(keys)) { failClosed(); return; }
    const unique = [...new Set(keys)];
    try { storage?.setItem(key, JSON.stringify(unique)); } catch { /* still use the network answer */ }
    publish(unique, true);
  } catch { /* Offline or temporary server failure: retain the account's last-known cache. */ }
}

/** Admin changes invalidate every versioned account cache in this browser, not the legacy cache. */
export function clearAccountModuleCaches(storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | null): void {
  if (!storage) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch { /* storage unavailable */ }
}
