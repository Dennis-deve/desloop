'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalRecord, SyncClient } from '@desloop/sync-client';
import { FILE, TEMPLATES, checklist, isPiece, newPiece, parsePiece, stats, toText, type Piece } from '../lib/creator';

const KIND = '.kind';
type Saved = { id: string; piece: Piece };

/** Write stories, scripts, posts and announcements. Guided sections, a checklist, and read-aloud. On the device, synced like every project. */
export function CreatorStudio({ client, onExit, adult = false }: { client: SyncClient; onExit: () => void; adult?: boolean }) {
  const [list, setList] = useState<Saved[]>([]);
  const [cur, setCur] = useState<Saved | null>(null);
  const load = useCallback(async () => {
    const all = (await client.listProjects()) as unknown as LocalRecord[];
    setList(all.map((p) => ({ id: p.id, f: (p.data as unknown as { files: Record<string, string> }).files })).filter((p) => isPiece(p.f)).map((p) => ({ id: p.id, piece: parsePiece(p.f[FILE]) })));
  }, [client]);
  useEffect(() => { void load(); }, [load]);

  async function create(key: string) {
    const piece = newPiece(key);
    const id = await client.saveProject({ name: piece.title, files: { [FILE]: JSON.stringify(piece), [KIND]: 'creator' } });
    await load(); setCur({ id, piece });
  }
  if (cur) return <Editor key={cur.id} client={client} item={cur} onBack={async () => { setCur(null); await load(); }} />;
  const templates = TEMPLATES.filter((t) => adult || !t.adultOnly);
  return (
    <>
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>✍️ Creator studio</h2>
      <p>Write stories, video scripts, posts and announcements. Each one has guiding questions and a checklist so you know when it is ready.</p>
      <section className="card reallife"><h3>🌍 Why this matters</h3><p style={{ margin: 0 }}>People who can explain an idea clearly in words, on screen or in a short post can sell a product, run a campaign, teach a class or lead a team. Creators and writers are part of every business.</p></section>
      <h3>Start something</h3>
      <ul className="grid two">{templates.map((t) => (
        <li key={t.key} className="card" style={{ marginTop: 0 }}><h3 style={{ margin: 0 }}>{t.emoji} {t.name}</h3><p>{t.blurb}</p><button onClick={() => create(t.key)} data-testid={`new-piece-${t.key}`}>Start</button></li>
      ))}</ul>
      {list.length > 0 && <>
        <h3>My writing</h3>
        <ul data-testid="piece-list" className="grid two">{list.map((s) => (
          <li key={s.id} className="card" style={{ marginTop: 0 }}><b>{s.piece.title || 'Untitled'}</b> <small>({TEMPLATES.find((t) => t.key === s.piece.template)?.name})</small>
            <div className="row" style={{ marginTop: 8 }}>
              <button onClick={() => setCur(s)}>Open</button>
              <button className="danger small" onClick={async () => { if (confirm(`Delete "${s.piece.title || 'Untitled'}"?`)) { await client.deleteProject(s.id); await load(); } }}>Delete</button>
            </div></li>
        ))}</ul></>}
    </>
  );
}

function Editor({ client, item, onBack }: { client: SyncClient; item: Saved; onBack: () => void }) {
  const [piece, setPiece] = useState<Piece>(item.piece);
  const [saved, setSaved] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t = TEMPLATES.find((x) => x.key === piece.template)!;
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const save = useCallback(async (p: Piece) => {
    await client.saveProject({ id: item.id, name: p.title.trim() || 'Untitled', files: { [FILE]: JSON.stringify(p), [KIND]: 'creator' } });
    setSaved(true);
  }, [client, item.id]);
  const change = (p: Piece) => { setPiece(p); setSaved(false); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void save(p), 600); };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel(); }, []);

  const body = piece.sections.map((x) => x.text).join('\n');
  const st = stats(body);
  const checks = checklist(piece);
  const done = checks.filter((c) => c.ok).length;

  function speak() {
    if (!canSpeak) return;
    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(body || piece.title); u.onend = () => setSpeaking(false); u.onerror = () => setSpeaking(false);
    setSpeaking(true); window.speechSynthesis.speak(u);
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toText(piece)], { type: 'text/plain;charset=utf-8' }));
    a.download = `${(piece.title.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'my-writing').slice(0, 40)}.txt`; a.click();
  }

  return (
    <>
      <div className="row between">
        <button className="ghost small" onClick={async () => { if (timer.current) clearTimeout(timer.current); await save(piece); onBack(); }}>Save and go back</button>
        <span data-testid="piece-save-state" style={{ fontWeight: 700 }}>{saved ? 'Saved on this device' : 'Saving…'}</span>
      </div>
      <h2 style={{ marginBottom: 4 }}>{t.emoji} {t.name}</h2>
      <p style={{ margin: '0 0 8px' }}><small>{t.why}</small></p>
      <label>Title<input data-testid="piece-title" value={piece.title} maxLength={80} onChange={(e) => change({ ...piece, title: e.target.value })} /></label>
      {piece.sections.map((sec, i) => (
        <label key={sec.key} style={{ marginTop: 12 }}>{sec.label}
          <small style={{ fontWeight: 600 }}>{sec.prompt}</small>
          <textarea rows={t.limit ? 4 : 6} data-testid={`piece-${sec.key}`} value={sec.text} maxLength={4000} onChange={(e) => change({ ...piece, sections: piece.sections.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
        </label>
      ))}
      <section className="card" data-testid="piece-stats">
        <div className="row">
          <span className="chip">{st.words} words</span>
          {t.limit && <span className={`chip ${body.length > t.limit ? 'warn' : 'good'}`}>{body.length}/{t.limit} characters</span>}
          <span className="chip">~{st.minutesToRead} min to read</span>
          {piece.template === 'script' && <span className="chip">~{st.minutesToSpeak} min to say aloud</span>}
          {st.grade !== null && <span className="chip" title="A rough school grade. Lower is easier to read.">Reading level: grade {st.grade}</span>}
        </div>
      </section>
      <section className="card" data-testid="piece-checklist">
        <h3 style={{ marginTop: 0 }}>Checklist: {done} of {checks.length}</h3>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>{checks.map((c, i) => <li key={i}>{c.ok ? '✅' : '⬜'} {c.text}</li>)}</ul>
      </section>
      <div className="row" style={{ marginTop: 12 }}>
        {canSpeak && <button className="ghost" onClick={speak} data-testid="piece-speak">{speaking ? '⏹ Stop' : '🔊 Read it aloud'}</button>}
        <button onClick={download} data-testid="piece-download">⬇ Download (.txt)</button>
      </div>
      {canSpeak && <small>Reading aloud helps you hear where a sentence is too long or does not sound right.</small>}
    </>
  );
}
