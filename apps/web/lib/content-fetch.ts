/** A content request was rejected by the server, rather than merely being offline. */
export class ContentRequestError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Content request failed (${status})`);
    this.name = 'ContentRequestError';
    this.status = status;
  }
}

type ContentCache = Pick<Cache, 'match' | 'put'>;

/** Fetch content, using the saved copy only for connectivity and transient server failures. */
export async function fetchContentJson<T>(
  url: string,
  token: string,
  cache: ContentCache | null,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  let response: Response | undefined;
  try {
    response = await fetcher(url, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // The network is unavailable or timed out; a previously saved copy may work.
  }

  if (response?.ok) {
    // Parse first so malformed server content is never saved as a valid offline copy.
    const content = (await response.clone().json()) as T;
    try { await cache?.put(url, response); } catch { /* storage unavailable: still show the network response */ }
    return content;
  }

  if (response && response.status !== 408 && response.status !== 429 && response.status < 500) {
    // In particular, do not use an old copy when the server says access is forbidden,
    // the session is invalid, or the lesson no longer exists.
    throw new ContentRequestError(response.status);
  }

  let hit: Response | undefined;
  try { hit = await cache?.match(url); } catch { /* storage unavailable */ }
  if (hit) return (await hit.json()) as T;
  throw new Error('offline-and-not-saved');
}
