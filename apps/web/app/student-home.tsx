'use client';
import { AccountLinks } from './account-links';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { ConflictNotice, RejectedChange, SyncClient } from '@desloop/sync-client';
import { describeConflict, describeSync } from '../lib/sync-status';
import { getSyncClient } from '../lib/sync';
import { downloadAll, getCatalog, type CatalogEntry } from '../lib/content';
import { loadTokens, logout, SESSION_STORAGE_KEY } from '../lib/session';
import { cachedAccountAge, refreshAccountAge } from '../lib/account-age';
import { api } from '../lib/api';
import { LessonPlayer } from './lesson-player';
import { CodingLab } from './coding-lab';
import { WebBuilder } from './web-builder';
import { AiStudio } from './ai-studio';
import { RoboticsLab } from './robotics-lab';
import { DataLab } from './data-lab';
import { MlLab } from './ml-lab';
import { NetworkLab } from './network-lab';
import { DesignStudio } from './design-studio';
import { Careers } from './careers';
import { CreatorStudio } from './creator-studio';
import { EXTRA_LABS } from './extra-labs';
import { allowed, isBand, type Band } from '../lib/age';
import { Challenges } from './challenges';
import { warmPythonRuntime } from '../lib/runner';
import { Loop } from './mascot';
import { localDay, saveNudgeState } from '../lib/nudge-state';
import { PathPanel } from './path-panel';
import { MyClassroom } from './classroom';
import { FirstWeek } from './first-week';
import { Logo } from './logo';
import { Achievements } from './achievements';
import { useModules } from '../lib/modules';

type Progress = { furthestStep: number; completed: boolean };

export function StudentHome({ onSignOut }: { onSignOut: () => void }) {
  const [ready, setReady] = useState(true);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [status, setStatus] = useState('');
  const [conflicts, setConflicts] = useState<ConflictNotice[]>([]);
  const [rejected, setRejected] = useState<RejectedChange[]>([]);
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [client, setClient] = useState<SyncClient | null>(null);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const mods = useModules();
  const [saved, setSaved] = useState<number | null>(null);
  // Every lab and lesson has its own address (/learn/coding, /learn/lesson/<id>), so links, the back button and bookmarks work.
  const router = useRouter();
  // The address in the browser bar decides the view. It is read from the browser itself, not from the router's copy, because a lab address
  // opened offline is served from the saved /learn page (same app, different address).
  const routerPath = usePathname();
  const [path, setPath] = useState(() => (typeof window === 'undefined' ? '/learn' : window.location.pathname));
  useEffect(() => { setPath(window.location.pathname); }, [routerPath]);
  useEffect(() => {
    const f = () => setPath(window.location.pathname);
    window.addEventListener('popstate', f);
    return () => window.removeEventListener('popstate', f);
  }, []);
  const slug = path.replace(/^\/learn\/?/, '').split('/').filter(Boolean);
  const view = slug[0] ?? null;
  const open = view === 'lesson' ? (slug[1] ?? null) : null;
  const go = (v: string) => router.push(`/learn/${v}`);
  const exit = () => router.push('/learn');
  const [ageBand, setAgeBand] = useState<Band | null>(null);
  useEffect(() => {
    let live = true;
    let generation = 0;
    let storage: Storage | null = null;
    try { storage = window.localStorage; } catch { /* unavailable storage falls back to youngest */ }
    const currentToken = () => loadTokens()?.accessToken ?? '';
    const update = () => {
      const ticket = ++generation;
      const token = currentToken();
      setAgeBand(cachedAccountAge(token, storage));
      void refreshAccountAge(token, currentToken, () => api('GET', '/auth/me'),
        () => live && generation === ticket, storage, setAgeBand);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SESSION_STORAGE_KEY || event.key === null) update();
    };
    update();
    window.addEventListener('storage', onStorage);
    return () => { live = false; window.removeEventListener('storage', onStorage); };
  }, []);
  const adult = ageBand === 'adult';
  useEffect(() => { document.body.classList.toggle('adult', adult); return () => document.body.classList.remove('adult'); }, [adult]);
  const [pyReady, setPyReady] = useState(false);
  const catalogRef = useRef<CatalogEntry[]>([]);

  const refresh = useCallback(async (c: SyncClient) => {
    const next: Record<string, Progress> = {};
    for (const l of catalogRef.current) {
      const p = await c.getProgress(l.id);
      if (p) next[l.id] = { furthestStep: p.furthestStep, completed: p.completed };
    }
    setProgress(next);
    const count = await c.pendingCount();
    setPending(count);
    setRejected(await c.rejectedChanges());
    setConflicts(await c.conflictNotices());
    return count;
  }, []);

  const syncNow = useCallback(
    async (c: SyncClient) => {
      try {
        const r = await c.trySync();
        const count = await refresh(c);
        const message = describeSync(r, count);
        setStatus(message.status);
      } catch {
        // Do not clear a session here: it may have been replaced by another tab while
        // this sync was waiting, and storage or server errors are not proof of logout.
        setStatus('Could not sync. Try again, or sign out and sign in again.');
        try { await refresh(c); } catch { /* local storage may also be unavailable */ }
      }
    },
    [refresh],
  );

  useEffect(() => {
    setOnline(navigator.onLine);
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      const c = await getSyncClient();
      if (!live) return;
      setClient(c);
      try {
        const cat = await getCatalog();
        catalogRef.current = cat.lessons;
        setCatalog(cat.lessons);
      } catch {
        setStatus('Connect once to download your lessons.');
      }
      await refresh(c);
      if (navigator.onLine) {
        await syncNow(c);
        // Save every lesson for offline use in the background.
        downloadAll().then((n) => live && setSaved(n)).catch(() => {});
        warmPythonRuntime().then((ok) => live && setPyReady(ok));
      }
    })();
    return () => { live = false; };
  }, [refresh, syncNow]);

  useEffect(() => {
    const on = () => { setOnline(true); if (client) void syncNow(client); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [client, syncNow]);

  if (!ready) return null;

  const band: Band = isBand(ageBand) ? ageBand : '7-12';
  const on = (key: string) => mods.has(key);
  if (view === 'coding' && client && on('code-studio')) return <CodingLab client={client} onExit={exit} />;
  if (view === 'web' && client && on('web-builder')) return <WebBuilder client={client} onExit={exit} />;
  if (view === 'ai' && on('ai-studio')) return <AiStudio onExit={exit} />;
  if (view === 'game' && client && on('game-studio')) return <WebBuilder mode="game" client={client} onExit={exit} />;
  if (view === 'robotics' && on('robotics')) return <RoboticsLab onExit={exit} />;
  if (view === 'data' && on('data-lab')) return <DataLab onExit={exit} adult={adult} />;
  const extraLab = EXTRA_LABS.find((l) => l.key === view && on(l.key) && allowed(l.min, ageBand));
  if (extraLab) return <>{extraLab.render({ client: client ?? null, band, onExit: exit })}</>;
  if (view === 'creator' && client && on('creator-studio')) return <CreatorStudio client={client} onExit={exit} adult={adult} />;
  if (view === 'careers' && client && on('careers') && allowed('13-17', ageBand)) return <Careers client={client} onExit={exit} adult={adult} />;
  if (view === 'design' && client && on('design-studio')) return <DesignStudio client={client} onExit={exit} />;
  if (view === 'network' && on('network-sim')) return <NetworkLab onExit={exit} />;
  if (view === 'ml' && on('ml-lab')) return <MlLab onExit={exit} />;

  if (open && client) {
    return (
      <LessonPlayer
        client={client}
        lessonId={open}
        onExit={async () => {
          void saveNudgeState({ learnedDay: localDay() });
          await refresh(client); // load the new progress first so the list never flashes old numbers
          exit();
          if (navigator.onLine) void syncNow(client);
        }}
      />
    );
  }

  const doneCount = catalog.filter((l) => progress[l.id]?.completed).length;
  const emoji: Record<string, string> = { html: '🧱', css: '🎨', javascript: '⚡', python: '🐍' };

  return (
    <>
      <header className="topbar">
        <div className="brand"><Logo />{!adult && <Loop size={44} />}</div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}><AccountLinks /><button className="ghost small" onClick={() => { logout(); onSignOut(); }}>Sign out</button></div>
      </header>

      <div className="statusbar">
        <span className={`chip ${online ? 'good' : 'warn'}`} data-testid="net-status-chip">{online ? '● Online' : '● Offline'}</span>
        {catalog.length > 0 && <span className="chip">⭐ {doneCount} of {catalog.length} lessons done</span>}
      </div>
      <p role="status" data-testid="net-status" style={{ color: 'var(--ink-soft)', fontSize: '0.9rem', margin: '8px 0 0' }}>
        {online ? 'Online' : 'Offline'} · {pending} change{pending === 1 ? '' : 's'} waiting to sync
        {status ? ` · ${status}` : ''}
      </p>
      {online && client && <button className="ghost small" onClick={() => { void syncNow(client); }}>Sync now</button>}
      {conflicts.length > 0 && <div className="msg info" role="alert">
        <p>Project sync conflicts need review. Mark each one reviewed only after checking your work.</p>
        <ul>{conflicts.map((notice) => <li key={notice.changeId}>
          <p>{describeConflict(notice)}</p>
          <p>Project ID: {notice.id}{notice.conflictId ? ` · Copy ID: ${notice.conflictId}` : ''} · {notice.at}</p>
          <button className="ghost small" onClick={async () => {
            if (!client) return;
            try { await client.dismissConflictNotices([notice.changeId]); await refresh(client); }
            catch { setStatus('Could not update the notice. Try again.'); }
          }}>Mark reviewed</button>
        </li>)}</ul>
      </div>}
      {rejected.length > 0 && <details className="msg info">
        <summary>Previous rejected sync changes ({rejected.length})</summary>
        <p>These were removed from the waiting queue when the server rejected them. Check your work; later syncs may have succeeded.</p>
        <ul>{rejected.slice(-5).reverse().map((item, index) => <li key={`${item.changeId ?? item.id}-${index}`}>
          {item.entity.replace('_', ' ')} · {item.reason} · {item.at} · ID: {item.id}
        </li>)}</ul>
        {rejected.length > 5 && <p>Showing the 5 most recent recorded rejections.</p>}
      </details>}
      {!mods.known && <p className="msg info" role="status">Connect to check which extra activities are available for this account. You can still try opening your saved lessons.</p>}
      <p className="msg info">Sharing a device? Use a separate browser profile for each account. Signing out does not remove saved work from this device.</p>
      {saved !== null && saved >= catalog.filter((l) => !l.locked).length && <p data-testid="offline-ready" className="msg ok">All lessons are saved for offline use.</p>}
      {pyReady && <p data-testid="python-ready" className="msg ok">Python is saved for offline use.</p>}

      <MyClassroom />
      <FirstWeek adult={adult} onStartLesson={(wantsProject) => {
        const available = catalog.filter((l) => !l.locked);
        const next = (wantsProject ? available.find((l) => l.hasPractical) : undefined) ?? available.find((l) => !progress[l.id]?.completed) ?? available[0];
        if (next) go(`lesson/${next.id}`);
      }} />
      <PathPanel adult={adult} onChanged={() => { void getCatalog().then((c) => { catalogRef.current = c.lessons; setCatalog(c.lessons); }).catch(() => undefined); }} />
      {mods.has('gamification') && <Achievements />}
      {mods.has('competitions') && <Challenges />}
      <div className="row" style={{ marginTop: 14 }}>
        {on('code-studio') && <button onClick={() => go('coding')} data-testid="open-lab" disabled={!client}>🚀 Coding lab</button>}
        {on('web-builder') && <button onClick={() => go('web')} data-testid="open-builder" disabled={!client}>🌐 Web builder</button>}
        {on('ai-studio') && <button onClick={() => go('ai')} data-testid="open-ai-studio">🤖 AI Studio</button>}
        {on('game-studio') && <button onClick={() => go('game')} data-testid="open-game" disabled={!client}>🎮 Game studio</button>}
        {on('robotics') && <button onClick={() => go('robotics')} data-testid="open-robotics">🤖 Robotics lab</button>}
        {EXTRA_LABS.filter((l) => on(l.key) && allowed(l.min, ageBand)).map((l) => <button key={l.key} onClick={() => go(l.key)} data-testid={`open-${l.key}`} disabled={!client && ['mobile-studio', 'startup-studio', 'product-studio'].includes(l.key)}>{l.emoji} {l.name}</button>)}
        {on('creator-studio') && <button onClick={() => go('creator')} data-testid="open-creator" disabled={!client}>✍️ Creator studio</button>}
        {on('careers') && allowed('13-17', ageBand) && <button onClick={() => go('careers')} data-testid="open-careers" disabled={!client}>💼 Careers</button>}
        {on('design-studio') && <button onClick={() => go('design')} data-testid="open-design" disabled={!client}>🎨 Design studio</button>}
        {on('network-sim') && <button onClick={() => go('network')} data-testid="open-network">🌐 Network lab</button>}
        {on('ml-lab') && <button onClick={() => go('ml')} data-testid="open-ml">🧠 ML lab</button>}
        {on('data-lab') && <button onClick={() => go('data')} data-testid="open-data">📊 Data lab</button>}
        {adult && on('referrals') && <a className="btn-link ghost" href="/refer" data-testid="open-refer">💚 Earn by sharing</a>}
        {adult && on('billing') && <a className="btn-link ghost" href="/plan" data-testid="open-plan">💳 My plan</a>}
      </div>
      {catalog.length === 0 && <p className="msg info">No lessons on this device yet.</p>}
      <ul className="grid two">
        {catalog.map((l) => {
          const p = progress[l.id];
          const step = Math.min(p?.furthestStep ?? 0, l.stepCount);
          const pct = p?.completed ? 100 : Math.round((step / Math.max(l.stepCount, 1)) * 100);
          const label = p?.completed ? 'Completed' : `Step ${step} of ${l.stepCount}`;
          return (
            <li key={l.id} className={`card lesson ${l.track}`} style={{ marginTop: 0 }}>
              <span className="emoji" aria-hidden>{emoji[l.track] ?? '📘'}</span>
              <h3>{l.title}</h3>
              <div className="row"><span className="chip track-badge">{l.track}</span><small>about {l.minutes} min</small></div>
              <div className="bar" aria-hidden><span style={{ width: `${pct}%` }} /></div>
              <div data-testid={`progress-${l.id}`} style={{ fontWeight: 700 }}>{p?.completed ? '✅ ' : ''}{label}</div>
              {l.locked ? (
                <button disabled data-testid={`locked-${l.id}`}>🔒 {l.locked === 'payment_required' ? 'Needs a plan' : 'Locked for now'}</button>
              ) : (
                <button onClick={() => go(`lesson/${l.id}`)}>
                  {p?.completed ? 'Review' : p?.furthestStep ? 'Continue' : 'Start'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
