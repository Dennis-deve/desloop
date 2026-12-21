'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalRecord, SyncClient } from '@desloop/sync-client';

/** One saved document per kind (like a CV). Loads it, autosaves it on the device, and syncs like any project. */
export function useSavedDoc<T>(client: SyncClient, kind: string, file: string, parse: (raw: unknown) => T, initial: T, name: string) {
  const [doc, setDoc] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState('');
  const id = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const all = (await client.listProjects()) as unknown as LocalRecord[];
      const p = all.map((x) => ({ id: x.id, f: (x.data as unknown as { files: Record<string, string> }).files })).find((x) => file in x.f);
      if (live && p) { id.current = p.id; setDoc(parse(p.f[file])); }
      if (live) setReady(true);
    })();
    return () => { live = false; if (timer.current) clearTimeout(timer.current); };
  }, [client, file]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = useCallback((next: T) => {
    setDoc(next); setState('Saving…');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => { id.current = await client.saveProject({ id: id.current, name, files: { [file]: JSON.stringify(next), '.kind': kind } }); setState('Saved on this device'); }, 600);
  }, [client, file, kind, name]);
  return { doc, change, ready, state };
}
