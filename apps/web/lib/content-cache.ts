/**
 * Select a content cache for the account named by an access token. This is a namespace,
 * not authentication: the API still verifies tokens and browser storage is not protected
 * against someone who controls the browser or its scripts.
 */
export function contentCacheName(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.typ !== 'access' || typeof payload.sub !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.sub)) return null;
    return `desloop-content-v2-${payload.sub.toLowerCase()}`;
  } catch {
    return null;
  }
}

/** Legacy shared caches are deliberately not read or removed: their ownership is unknown. */
export async function openContentCache(token: string, storage: Pick<CacheStorage, 'open'> | null): Promise<Cache | null> {
  const name = contentCacheName(token);
  if (!name || !storage) return null;
  try { return await storage.open(name); } catch { return null; }
}
