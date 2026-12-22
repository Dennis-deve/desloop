import { accessTokenSubject } from './account-subject.ts';

/** Select an account namespace, not an authentication boundary. */
export function contentCacheName(token: string): string | null {
  const subject = accessTokenSubject(token);
  return subject ? `desloop-content-v2-${subject}` : null;
}

/** Legacy shared caches are deliberately not read or removed: their ownership is unknown. */
export async function openContentCache(token: string, storage: Pick<CacheStorage, 'open'> | null): Promise<Cache | null> {
  const name = contentCacheName(token);
  if (!name || !storage) return null;
  try { return await storage.open(name); } catch { return null; }
}
