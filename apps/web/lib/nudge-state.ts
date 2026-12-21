/** A tiny note kept on the device so the service worker can remind a learner even with no connection. */
const CACHE = 'desloop-nudge';
const KEY = '/__nudge-state';
export interface NudgeState { streak?: number; learnedDay?: string; name?: string }

export const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export async function saveNudgeState(patch: NudgeState): Promise<void> {
  try {
    if (!('caches' in globalThis)) return;
    const c = await caches.open(CACHE);
    const cur = (await (await c.match(KEY))?.json().catch(() => ({}))) ?? {};
    await c.put(KEY, new Response(JSON.stringify({ ...cur, ...patch })));
  } catch { /* not supported here: the reminder is simply not available offline */ }
}
