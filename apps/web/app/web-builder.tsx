'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalRecord, SyncClient } from '@desloop/sync-client';
import { GAME_TEMPLATES, KIND_FILE, SITE_FILES, TEMPLATES, buildSiteDoc, isSite, kindOf, type SiteFile, type SiteFiles } from '../lib/site';

interface ProjectData { name: string; files: Record<string, string> }
type Site = { id: string; name: string; files: Record<string, string> };
export type Mode = 'web' | 'game';
const COPY = {
  web: { title: '🌐 Web builder', intro: 'Build a real website. You can use it with no internet, and your sites sync when you reconnect.', why: 'Every website and web app you use is built from these three things: HTML, CSS and JavaScript. Shops, schools, banks and games on the web all start this way.', start: 'Start from an idea', mine: 'My sites' },
  game: { title: '🎮 Game studio', intro: 'Make a game you can really play, then change the rules. Works with no internet.', why: 'Games are programs that check what you press, move things on the screen and keep score, many times every second. The same ideas power phone apps, simulations and the games people build careers on.', start: 'Pick a game to change', mine: 'My games' },
} as const;
const TAB_NAME: Record<SiteFile, string> = { 'index.html': 'HTML', 'style.css': 'CSS', 'script.js': 'JavaScript' };
const TAB_HELP: Record<SiteFile, string> = {
  'index.html': 'HTML is the skeleton: the words, pictures and buttons on the page.',
  'style.css': 'CSS is the paint: colours, sizes and spacing.',
  'script.js': 'JavaScript is the brain: what happens when someone taps or types.',
};

export function WebBuilder({ client, onExit, mode = 'web' }: { client: SyncClient; onExit: () => void; mode?: Mode }) {
  const copy = COPY[mode];
  const templates = mode === 'game' ? GAME_TEMPLATES : TEMPLATES;
  const [sites, setSites] = useState<Site[]>([]);
  const [current, setCurrent] = useState<Site | null>(null);

  const load = useCallback(async () => {
    const list = (await client.listProjects()) as unknown as LocalRecord[];
    setSites(list.map((p) => ({ id: p.id, ...(p.data as unknown as ProjectData) })).filter((p) => isSite(p.files) && kindOf(p.files) === mode) as Site[]);
  }, [client, mode]);
  useEffect(() => { void load(); }, [load]);

  async function create(key: string) {
    const t = templates.find((x) => x.key === key)!;
    const files = mode === 'game' ? { ...t.files, [KIND_FILE]: 'game' } : { ...t.files };
    const id = await client.saveProject({ name: t.name, files });
    await load();
    setCurrent({ id, name: t.name, files });
  }

  if (current) return <SiteEditor key={current.id} client={client} site={current} onBack={async () => { setCurrent(null); await load(); }} />;

  return (
    <>
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>{copy.title}</h2>
      <p>{copy.intro}</p>
      <section className="card reallife">
        <h3>🌍 Why this matters</h3>
        <p style={{ margin: 0 }}>{copy.why}</p>
      </section>
      <h3>{copy.start}</h3>
      <ul className="grid two">
        {templates.map((t) => (
          <li key={t.key} className="card" style={{ marginTop: 0 }}>
            <div style={{ fontSize: '2rem' }} aria-hidden>{t.emoji}</div>
            <h3 style={{ margin: '4px 0' }}>{t.name}</h3>
            <p style={{ margin: '0 0 10px' }}>{t.blurb}</p>
            <button onClick={() => create(t.key)} data-testid={`new-site-${t.key}`}>Use this</button>
          </li>
        ))}
      </ul>
      <h3>{copy.mine}</h3>
      <ul className="stack" style={{ listStyle: 'none', padding: 0 }} data-testid="site-list">
        {sites.length === 0 && <li>Nothing here yet. Pick one above.</li>}
        {sites.map((s) => (
          <li key={s.id} className="card row between" style={{ marginTop: 0, padding: 12 }}>
            <span>{s.name}</span>
            <span className="row">
              <button onClick={() => setCurrent(s)}>Open</button>
              <button className="danger small" onClick={async () => { if (confirm(`Delete "${s.name}"?`)) { await client.deleteProject(s.id); await load(); } }}>Delete</button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

const files0 = (f: Record<string, string>) => Object.fromEntries(SITE_FILES.map((k) => [k, f[k] ?? ''])) as SiteFiles;

function SiteEditor({ client, site, onBack }: { client: SyncClient; site: Site; onBack: () => void }) {
  const [name, setName] = useState(site.name);
  const extra = useRef<Record<string, string>>(site.files[KIND_FILE] ? { [KIND_FILE]: site.files[KIND_FILE] } : {});
  const [files, setFiles] = useState<SiteFiles>(() => Object.fromEntries(SITE_FILES.map((f) => [f, site.files[f] ?? ''])) as SiteFiles);
  const [tab, setTab] = useState<SiteFile>('index.html');
  const [frame, setFrame] = useState(() => buildSiteDoc(files0(site.files), { reportErrors: true }));
  const [phone, setPhone] = useState(false);
  const [log, setLog] = useState('');
  const [saved, setSaved] = useState(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = useCallback(async (n: string, f: SiteFiles) => {
    await client.saveProject({ id: site.id, name: n.trim() || 'Untitled', files: { ...f, ...extra.current } });
    setSaved(true);
  }, [client, site.id]);

  function change(n: string, f: SiteFiles) {
    setSaved(false);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void save(n, f), 700);
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => { setLog(''); setFrame(buildSiteDoc(f, { reportErrors: true })); }, 400);
  }
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); if (previewTimer.current) clearTimeout(previewTimer.current); }, []);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => { if (e.data?.desloop) setLog((l) => l + e.data.t + '\n'); };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  function download() {
    const blob = new Blob([buildSiteDoc(files)], { type: 'text/html' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name.trim().replace(/[^a-zA-Z0-9]+/g, '-') || 'my-site'}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return (
    <>
      <div className="row between">
        <button className="ghost small" onClick={async () => { if (saveTimer.current) clearTimeout(saveTimer.current); await save(name, files); onBack(); }}>Save and go back</button>
        <span data-testid="site-save-state" style={{ color: 'var(--ink-soft)', fontWeight: 700 }}>{saved ? 'Saved on this device' : 'Saving…'}</span>
      </div>
      <input aria-label="Site name" value={name} style={{ margin: '12px 0' }} onChange={(e) => { setName(e.target.value); change(e.target.value, files); }} />
      <div className="row" role="tablist" aria-label="Files">
        {SITE_FILES.map((f) => (
          <button key={f} role="tab" aria-selected={tab === f} className={tab === f ? '' : 'ghost'} data-testid={`tab-${TAB_NAME[f]}`} onClick={() => setTab(f)}>{TAB_NAME[f]}</button>
        ))}
      </div>
      <p style={{ margin: '8px 0', color: 'var(--ink-soft)' }}>{TAB_HELP[tab]}</p>
      <textarea className="code" aria-label={`${TAB_NAME[tab]} code`} rows={11} spellCheck={false} value={files[tab]}
        onChange={(e) => { const f = { ...files, [tab]: e.target.value }; setFiles(f); change(name, f); }} />
      <div className="row between" style={{ marginTop: 12 }}>
        <h3 style={{ margin: 0 }}>Live preview</h3>
        <span className="row">
          <button className={phone ? '' : 'ghost'} onClick={() => setPhone(true)} aria-pressed={phone}>📱 Phone</button>
          <button className={phone ? 'ghost' : ''} onClick={() => setPhone(false)} aria-pressed={!phone}>🖥️ Computer</button>
        </span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--surface-2)', borderRadius: 16, padding: 8, marginTop: 8 }}>
        {/* allow-scripts without allow-same-origin: the learner's page runs in an isolated origin and cannot reach the app. */}
        <iframe title="Preview" data-testid="site-preview" sandbox="allow-scripts allow-modals" srcDoc={frame}
          style={{ width: phone ? 375 : '100%', maxWidth: '100%', height: extra.current[KIND_FILE] === 'game' ? 500 : 340, background: '#fff', border: 0, borderRadius: 12 }} />
      </div>
      {log && <pre aria-label="Messages from your page" data-testid="site-log" style={{ whiteSpace: 'pre-wrap' }}>{log}</pre>}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="ghost" onClick={download} data-testid="site-download">⬇️ Download my site</button>
      </div>
    </>
  );
}
