import { api } from './api';

const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Asks the browser for permission and registers this phone for alerts. Returns a short, friendly result. */
export async function enablePush(): Promise<'on' | 'denied' | 'unsupported' | 'not-set-up'> {
  if (!pushSupported()) return 'unsupported';
  const cfg = await api<{ push: boolean; publicKey: string | null }>('GET', '/notify/config');
  if (!cfg.push || !cfg.publicKey) return 'not-set-up';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cfg.publicKey) }));
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await api('POST', '/notify/subscribe', { endpoint: j.endpoint, keys: j.keys });
  // Daily reminder that can run with no connection, where the browser allows it (installed app on Android Chrome).
  try { await (reg as any).periodicSync?.register('desloop-nudge', { minInterval: 12 * 3600 * 1000 }); } catch { /* not allowed here */ }
  return 'on';
}

export async function disablePush(): Promise<void> {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) { await api('POST', '/notify/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined); await sub.unsubscribe(); }
}

export async function pushIsOn(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.ready;
  return !!(await reg.pushManager.getSubscription());
}
