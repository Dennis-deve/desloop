import { API_URL, botHeaders, getAccessToken } from './session';

export class ApiError extends Error {
  constructor(public status: number, message: string, public problems?: string[]) { super(message); }
}

/** Signed-in JSON call for the online-only screens (parents, teachers, school admins). */
export async function api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const token = await getAccessToken();
  let res: Response | undefined;
  // Reads are safe to repeat, so a busy or restarting server gets a few patient retries. Writes are never repeated here.
  const attempts = method === 'GET' ? 3 : 1;
  for (let i = 0; i < attempts; i++) {
    try {
      res = await fetch(API_URL + path, {
        method,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...botHeaders() },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      res = undefined;
    }
    const retryable = !res || res.status === 502 || res.status === 503 || res.status === 504;
    if (!retryable || i === attempts - 1) break;
    const hinted = Number(res?.headers.get('retry-after')) || 0;
    await new Promise((r) => setTimeout(r, Math.min(hinted * 1000 || 400 * 2 ** i, 4000) + Math.random() * 250));
  }
  if (!res) throw new ApiError(0, 'You are offline. Connect to the internet and try again.');
  if (res.status === 204) return undefined as T;
  let data: any;
  try { data = await res.json(); } catch { data = undefined; }
  if (!res.ok) {
    const msg = typeof data?.message === 'string' ? data.message : Array.isArray(data?.message) ? data.message.join(', ') : 'Something went wrong.';
    const issues: string[] = Array.isArray(data?.issues) ? data.issues.map((i: any) => `${i.path ? `${i.path}: ` : ''}${i.message}`) : [];
    throw new ApiError(res.status, issues.length ? `${msg}: ${issues.slice(0, 4).join('; ')}` : msg, Array.isArray(data?.problems) ? data.problems : undefined);
  }
  return data as T;
}
