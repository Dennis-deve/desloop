import { API_URL, getAccessToken } from './session';
import { fetchContentJson } from './content-fetch';
import { checkExercise, type ExerciseValidation } from './exercise-check';

export interface RealLife { whatItIs: string; whatItDoes: string; whereUsed: string[]; youCouldBuild: string }

export type Step =
  | { type: 'read'; title: string; body: string; why: string }
  | { type: 'try'; title: string; instructions: string; starter: string; mustContain: string[]; validation?: ExerciseValidation; why: string }
  | { type: 'quiz'; question: string; choices: string[]; answer: number; explain: string }
  | { type: 'video'; title: string; url: string; transcript: string; why: string };

export interface CatalogEntry { id: string; title: string; track: string; order: number; minutes: number; stepCount: number; etag: string; course?: string; locked?: string | null }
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
  const token = await getAccessToken();
  return fetchContentJson<T>(url, token, cache);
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
  return checkExercise(step.mustContain, code, step.validation).passed;
}
