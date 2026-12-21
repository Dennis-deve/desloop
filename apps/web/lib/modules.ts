'use client';
import { useEffect, useState } from 'react';
import { API_URL, getAccessToken, loadTokens, SESSION_STORAGE_KEY } from './session';
import { cachedAccountModules, clearAccountModuleCaches, defaultModules, moduleCacheName, refreshAccountModules } from './account-modules';

export interface ModuleInfo { key: string; name: string; group: string; description: string }
const INVALIDATED = 'desloop-modules-invalidated';
const INVALIDATION_KEY = 'desloop.modules.invalidation.v1';

/** Module visibility is a UI hint only; the API enforces its own access and module rules. */
export function useModules() {
  const [state, setState] = useState<{ keys: string[]; known: boolean }>({ keys: [], known: false });
  useEffect(() => {
    let live = true;
    let generation = 0;
    let storage: Storage | null = null;
    try { storage = window.localStorage; } catch { /* unavailable storage */ }
    const currentToken = () => loadTokens()?.accessToken ?? '';
    const update = () => {
      const ticket = ++generation;
      const initial = currentToken();
      const scope = moduleCacheName(initial);
      const cached = cachedAccountModules(initial, storage);
      setState({ keys: cached ?? defaultModules(initial), known: cached !== null });
      if (!scope) return;
      void (async () => {
        const token = await getAccessToken();
        if (!live || generation !== ticket) return;
        if (moduleCacheName(currentToken()) !== scope) { update(); return; }
        if (moduleCacheName(token) !== scope) return;
        await refreshAccountModules(token, currentToken,
          (accessToken) => fetch(`${API_URL}/modules`, {
            headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10_000),
          }),
          () => live && generation === ticket, storage,
          (keys, known) => setState({ keys, known }));
      })().catch(() => { /* offline: retain this account's last-known cache */ });
    };
    const onStorage = (event: StorageEvent) => {
      const currentCache = moduleCacheName(currentToken());
      if (event.key === SESSION_STORAGE_KEY || event.key === INVALIDATION_KEY || event.key === null ||
          (event.key === currentCache && event.newValue === null)) update();
    };
    update();
    window.addEventListener('storage', onStorage);
    window.addEventListener(INVALIDATED, update);
    return () => {
      live = false;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(INVALIDATED, update);
    };
  }, []);
  return { has: (key: string) => state.keys.includes(key), keys: state.keys, known: state.known };
}

export function clearModuleCache() {
  try {
    const storage = window.localStorage;
    clearAccountModuleCaches(storage);
    // Notify other tabs even when no cache existed yet and a request is still in flight.
    storage.setItem(INVALIDATION_KEY, `${Date.now()}-${Math.random()}`);
  } catch { /* storage unavailable */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(INVALIDATED));
}
