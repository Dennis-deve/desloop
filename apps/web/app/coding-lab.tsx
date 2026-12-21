'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalRecord, SyncClient } from '@desloop/sync-client';
import { MentorPanel } from './mentor-panel';
import { useModules } from '../lib/modules';
import { isSite } from '../lib/site';
import { isDesign } from '../lib/design';
import { FILE_FOR, STARTER, jsFrameDoc, languageOf, runPython, type Language } from '../lib/runner';

interface ProjectData { name: string; files: Record<string, string>; conflictOf?: string }
type Project = { id: string; data: ProjectData };

export function CodingLab({ client, onExit }: { client: SyncClient; onExit: () => void }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [current, setCurrent] = useState<Project | null>(null);

  const load = useCallback(async () => {
    const list = (await client.listProjects()) as unknown as LocalRecord[];
    // Websites made in the Web Builder have three files and live there, so the lab never overwrites them.
    setProjects(list.map((p) => ({ id: p.id, data: p.data as unknown as ProjectData })).filter((p) => !isSite(p.data.files) && !isDesign(p.data.files) && !('.kind' in p.data.files)));
  }, [client]);
  useEffect(() => { void load(); }, [load]);

  async function create(lang: Language) {
    const id = await client.saveProject({ name: `My ${lang} project`, files: { [FILE_FOR[lang]]: STARTER[lang] } });
    await load();
    const list = (await client.listProjects()) as unknown as LocalRecord[];
    const rec = list.find((p) => p.id === id)!;
    setCurrent({ id, data: rec.data as unknown as ProjectData });
  }

  if (current) {
    return <Editor key={current.id} client={client} project={current} onBack={async () => { setCurrent(null); await load(); }} />;
  }

  return (
    <>
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>🚀 Coding lab</h2>
      <p>Everything here works with no internet. Your projects are saved on this device and sync later.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {(['html', 'javascript', 'python'] as Language[]).map((l) => (
          <button key={l} onClick={() => create(l)} data-testid={`new-${l}`}>New {l === 'html' ? 'web page' : l}</button>
        ))}
      </div>
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8, marginTop: 16 }} data-testid="project-list">
        {projects.length === 0 && <li>No projects yet. Make your first one!</li>}
        {projects.map((p) => (
          <li key={p.id} className="card row between" style={{ marginTop: 0, padding: 12 }}>
            <span>{p.data.name}{p.data.conflictOf ? ' (kept from another device)' : ''}</span>
            <span style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setCurrent(p)}>Open</button>
              <button className="danger small" onClick={async () => { if (confirm(`Delete "${p.data.name}"?`)) { await client.deleteProject(p.id); await load(); } }}>Delete</button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Editor({ client, project, onBack }: { client: SyncClient; project: Project; onBack: () => void }) {
  const mods = useModules();
  const lang = languageOf(project.data.files);
  const file = FILE_FOR[lang];
  const [name, setName] = useState(project.data.name);
  const [code, setCode] = useState(project.data.files[file] ?? '');
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);
  const [frame, setFrame] = useState('');
  const [saved, setSaved] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = useCallback(async (n: string, c: string) => {
    await client.saveProject({ id: project.id, name: n.trim() || 'Untitled', files: { [file]: c } });
    setSaved(true);
  }, [client, project.id, file]);

  // Save a moment after typing stops, so nothing is lost if the tab closes.
  function edit(n: string, c: string) {
    setSaved(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(n, c), 700);
  }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data && e.data.desloop) setOutput((o) => o + e.data.t + '\n');
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  async function run() {
    await save(name, code);
    setOutput('');
    if (lang === 'html') setFrame(code);
    else if (lang === 'javascript') setFrame(jsFrameDoc(code));
    else {
      setRunning(true);
      setOutput('Running…\n');
      const r = await runPython(code);
      setOutput(r.output + (r.error ? `\n${r.error}` : ''));
      setRunning(false);
    }
  }

  return (
    <>
      <button className="ghost small" onClick={async () => { if (timer.current) clearTimeout(timer.current); await save(name, code); onBack(); }}>Save and go back</button>
      <input aria-label="Project name" value={name} onChange={(e) => { setName(e.target.value); edit(e.target.value, code); }}
        style={{ margin: '12px 0' }} />
      <textarea className="code" aria-label="Code editor" value={code} onChange={(e) => { setCode(e.target.value); edit(name, e.target.value); }} rows={12} spellCheck={false}
        />
      <div style={{ marginTop: 8, display: 'flex', gap: 12, alignItems: 'center' }}>
        <button onClick={run} disabled={running}>{running ? 'Running…' : 'Run'}</button>
        <span data-testid="save-state">{saved ? 'Saved on this device' : 'Saving…'}</span>
      </div>
      {lang !== 'python' && frame && (
        // allow-scripts without allow-same-origin: learner code runs in an isolated opaque origin.
        <iframe title="Result" sandbox="allow-scripts" srcDoc={frame} style={{ width: '100%', height: lang === 'html' ? 220 : 1, background: '#fff', border: 0, marginTop: 8 }} />
      )}
      {(lang !== 'html') && (
        <pre aria-label="Output" data-testid="output" style={{ minHeight: 60, whiteSpace: 'pre-wrap' }}>{output}</pre>
      )}
      {mods.has('ai-mentor') && <MentorPanel agent="coach" topic={lang} getCode={() => code} />}
    </>
  );
}
