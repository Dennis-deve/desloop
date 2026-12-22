import { API_URL, getAccessToken } from './session';

export interface RealLife { whatItIs: string; whatItDoes: string; whereUsed: string[]; youCouldBuild: string }

export type Step =
  | { type: 'read'; title: string; body: string; why: string }
  | { type: 'try'; title: string; instructions: string; starter: string; mustContain: string[]; why: string }
  | { type: 'quiz'; question: string; choices: string[]; answer: number; explain: string }
  | { type: 'video'; title: string; url: string; transcript: string; why: string }
  | { type: 'practical'; title: string; brief: string; options: PracticalOption[]; why: string };
export interface PracticalOption { tool: string; steps: string[]; deliverable: string; mustContain?: string[]; starter?: string }

export interface CatalogEntry { id: string; title: string; track: string; order: number; minutes: number; stepCount: number; etag: string; course?: string; locked?: string | null; hasPractical?: boolean }
export interface Catalog { contentVersion: number; lessons: CatalogEntry[] }
export interface Lesson { id: string; title: string; track: string; realLife: RealLife; steps: Step[] }

const CACHE = 'desloop-content-v1';

async function cacheOpen(): Promise<Cache | null> {
  try { return 'caches' in globalThis ? await caches.open(CACHE) : null; } catch { return null; }
}

/** Network first so learners get updates; the saved copy answers when there is no connection. */
async function getJson<T>(path: string): Promise<T> {
  const url = API_URL + path;
  const cache = await cacheOpen();
  try {
    const token = await getAccessToken();
    const res = await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(10_000) });
    if (res.ok) {
      await cache?.put(url, res.clone());
      return (await res.json()) as T;
    }
    if (res.status === 401) throw new Error('auth');
  } catch (err) {
    if ((err as Error).message === 'auth') {
      const hit = await cache?.match(url);
      if (hit) return (await hit.json()) as T;
      throw err;
    }
  }
  const hit = await cache?.match(url);
  if (hit) return (await hit.json()) as T;
  throw new Error('offline-and-not-saved');
}

export const getCatalog = () => getJson<Catalog>('/content/catalog');
export const getLesson = (id: string) => getJson<Lesson>(`/content/lessons/${encodeURIComponent(id)}`);

/** Saves every lesson for offline use. Returns how many are ready. */
export async function downloadAll(): Promise<number> {
  const catalog = await getCatalog();
  let ok = 0;
  for (const l of catalog.lessons.filter((x) => !x.locked)) {
    try { await getLesson(l.id); ok++; } catch { /* try again next time */ }
  }
  return ok;
}

export function stepIsDone(step: Step, code: string): boolean {
  if (step.type !== 'try') return true;
  const text = code.toLowerCase();
  return step.mustContain.every((m) => text.includes(m.toLowerCase()));
}
