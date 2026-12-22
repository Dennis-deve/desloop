'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Msg, errText } from './ui-bits';
import { useModules } from '../lib/modules';
import { useT } from './use-t';

export interface Tool { key: string; name: string; category: string; url: string; summary: string; note?: string; guide?: string[]; newProjectUrl?: string; shareHint?: string }
const CAT: Record<string, string> = { code: '💻 Code', game: '🎮 Games', ai: '🤖 AI', robotics: '🦾 Robotics', security: '🛡️ Security practice', learn: '📚 Learn' };

export function ToolsPanel() {
  const mods = useModules();
  const t = useT();
  const [data, setData] = useState<{ band: string; tools: Tool[] } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api('GET', '/integrations/tools').then(setData).catch((e) => setError(errText(e))); }, []);
  const groups = Object.entries(CAT).map(([k, label]) => ({ label, tools: (data?.tools ?? []).filter((t) => t.category === k) })).filter((g) => g.tools.length);
  return (
    <section data-testid="tools">
      <h2>🧰 {t('tools.title')}</h2>
      <p>Other places to practise what you learn. They open in a new tab and belong to other companies. {data?.band === '7-12' && 'Ask a grown-up before you make an account anywhere.'}</p>
      <Msg error={error} />
      {groups.map((g) => (
        <div key={g.label}>
          <h3>{g.label}</h3>
          <div className="grid">
            {g.tools.map((t) => (
              <article key={t.key} className="card" data-testid={`tool-${t.key}`}>
                <h4 style={{ margin: 0 }}>{t.name}</h4>
                <p>{t.summary}</p>
                {t.note && <p className="note">{t.note}</p>}
                {t.guide && <details><summary>How to use it</summary><ol>{t.guide.map((g, i) => <li key={i}>{g}</li>)}</ol>{t.shareHint && <p className="note">{t.shareHint}</p>}</details>}
                <a className="btn-link ghost small" href={t.newProjectUrl ?? t.url} target="_blank" rel="noopener noreferrer">{t.newProjectUrl ? 'Start a new project ↗' : 'Open ↗'}</a>
              </article>
            ))}
          </div>
        </div>
      ))}
      {mods.has('server-languages') && <ServerRunner />}
      {data && data.band !== '7-12' && <GithubExport />}
    </section>
  );
}

function GithubExport() {
  const [token, setToken] = useState('');
  const [repo, setRepo] = useState('');
  const [priv, setPriv] = useState(true);
  const [files, setFiles] = useState<{ path: string; content: string }[]>([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="card" data-testid="github-export">
      <h3>Save to GitHub</h3>
      <p>Pick the files of your project. We make a new repository on <b>your</b> GitHub account and add them. Make a token at GitHub → Settings → Developer settings → Fine-grained tokens, with permission to create repositories and write contents. It is used once and never saved.</p>
      <label>Files <input type="file" multiple onChange={async (e) => {
        const list = Array.from(e.target.files ?? []).slice(0, 40);
        const out: { path: string; content: string }[] = [];
        for (const f of list) { if (f.size > 200_000) { setError(`${f.name} is too large`); return; } out.push({ path: f.name.replace(/[^A-Za-z0-9._-]/g, '-'), content: await f.text() }); }
        setFiles(out); setError('');
      }} data-testid="gh-files" /></label>
      <label>Repository name <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="my-first-site" data-testid="gh-repo" /></label>
      <label>GitHub token <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" data-testid="gh-token" /></label>
      <label><input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> Keep it private</label>
      <Msg error={error} ok={msg} />
      <button disabled={busy || !files.length || !repo || token.length < 20} onClick={async () => {
        setBusy(true); setError(''); setMsg('');
        try { const r = await api('POST', '/integrations/github/export', { token, repo, private: priv, files }); setMsg(`Saved ${r.files} file(s): ${r.url}`); setToken(''); }
        catch (e) { setError(errText(e)); } finally { setBusy(false); }
      }} data-testid="gh-go">{busy ? 'Saving…' : 'Save to GitHub'}</button>
    </div>
  );
}

const HELLO: Record<string, string> = {
  java: 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Hello, builder!");\n  }\n}\n',
  cpp: '#include <iostream>\nint main() {\n  std::cout << "Hello, builder!" << std::endl;\n}\n',
  c: '#include <stdio.h>\nint main() {\n  printf("Hello, builder!\\n");\n}\n',
};

/** Java, C++ and others run on a separate locked-down server: short time, small memory, no internet. */
function ServerRunner() {
  const [langs, setLangs] = useState<{ key: string; label: string }[]>([]);
  const [on, setOn] = useState(true);
  const [lang, setLang] = useState('java');
  const [src, setSrc] = useState(HELLO.java);
  const [stdin, setStdin] = useState('');
  const [out, setOut] = useState<{ ok: boolean; status: string; stdout: string; stderr: string; compileOutput: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('GET', '/runner/languages').then((r) => { setLangs(r.languages); setOn(r.enabled); }).catch(() => undefined); }, []);
  return (
    <div className="card" data-testid="server-runner">
      <h3>Java, C++ and more</h3>
      {!on && <p className="note">The code runner is not switched on for this site yet.</p>}
      <label>Language <select value={lang} onChange={(e) => { setLang(e.target.value); if (HELLO[e.target.value]) setSrc(HELLO[e.target.value]); }} data-testid="runner-lang">{langs.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}</select></label>
      <textarea rows={10} value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} style={{ fontFamily: 'monospace' }} data-testid="runner-src" />
      <label>Input (optional) <input value={stdin} onChange={(e) => setStdin(e.target.value)} /></label>
      <Msg error={error} />
      <button disabled={busy || !on} data-testid="runner-run" onClick={async () => {
        setBusy(true); setError(''); setOut(null);
        try { setOut(await api('POST', '/runner/run', { language: lang, source: src, stdin })); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
      }}>{busy ? 'Running…' : '▶ Run'}</button>
      {out && <pre data-testid="runner-out" style={{ whiteSpace: 'pre-wrap' }}>{[out.compileOutput, out.stdout, out.stderr].filter(Boolean).join('\n') || out.status}</pre>}
    </div>
  );
}
