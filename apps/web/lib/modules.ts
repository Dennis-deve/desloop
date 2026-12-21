'use client';
import { useEffect, useState } from 'react';
import { api } from './api';
import { loadTokens } from './session';

export interface ModuleInfo { key: string; name: string; group: string; description: string }

const KEY = 'desloop.modules';
// Before the first answer from the server (or on a brand new offline device) every built branch is assumed on,
// so a learner is never locked out of what they already use.
const BUILT = ['learn', 'code-studio', 'web-builder', 'ai-studio', 'game-studio', 'robotics', 'data-lab', 'competitions', 'ml-lab', 'network-sim', 'design-studio', 'careers', 'creator-studio', 'cyber-range', 'iot-lab', 'mobile-studio', 'cloud-lab', 'devops-lab', 'product-studio', 'startup-studio', 'blockchain-lab', 'xr-studio', 'simulation-lab', 'ai-mentor', 'gamification', 'parents', 'schools', 'billing'];

function cached(): string[] | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as string[]) : null;
  } catch { return null; }
}

/** Which branches are on for this user. Remembered on the device, so it works offline. */
export function useModules() {
  const [keys, setKeys] = useState<string[]>(() => cached() ?? BUILT);
  useEffect(() => {
    if (!loadTokens()) return;
    let live = true;
    api<ModuleInfo[]>('GET', '/modules')
      .then((list) => {
        const k = list.map((m) => m.key);
        try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* storage unavailable */ }
        if (live) setKeys(k);
      })
      .catch(() => { /* offline or busy: keep what we remembered */ });
    return () => { live = false; };
  }, []);
  return { has: (key: string) => keys.includes(key), keys };
}

export function clearModuleCache() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
