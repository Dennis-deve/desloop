'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalRecord, SyncClient } from '@desloop/sync-client';
import { CV_FILE, EMPTY_CV, INTERVIEW, isCv, parseCv, review, toHtml, type Cv } from '../lib/careers';

const KIND = '.kind';
type Saved = { id: string; name: string; cv: Cv };

/** Build a CV and portfolio, then practise interview answers. Stays on the device unless the learner downloads it. */
export function Careers({ client, onExit, adult = false }: { client: SyncClient; onExit: () => void; adult?: boolean }) {
  const [tab, setTab] = useState<'cv' | 'interview'>('cv');
  return (
    <>
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>💼 Careers</h2>
      <section className="card reallife"><h3>🌍 Why this matters</h3><p style={{ margin: 0 }}>People hire and choose students for programmes because of what they can show: projects, skills and how clearly they explain themselves. Start your portfolio now and it grows with you.</p></section>
      <div className="row" role="tablist">
        <button role="tab" aria-selected={tab === 'cv'} className={tab === 'cv' ? '' : 'ghost'} onClick={() => setTab('cv')} data-testid="tab-cv">📄 My CV</button>
        <button role="tab" aria-selected={tab === 'interview'} className={tab === 'interview' ? '' : 'ghost'} onClick={() => setTab('interview')} data-testid="tab-interview">🎤 Interview practice</button>
      </div>
      {tab === 'cv' ? <CvEditor client={client} adult={adult} /> : <Interview />}
    </>
  );
}

function CvEditor({ client, adult }: { client: SyncClient; adult: boolean }) {
  const [saved, setSaved] = useState<Saved | null | undefined>(undefined);
  const [cv, setCv] = useState<Cv>(EMPTY_CV);
  const [state, setState] = useState('');
  const idRef = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const all = (await client.listProjects()) as unknown as LocalRecord[];
    const p = all.map((x) => ({ id: x.id, d: x.data as unknown as { name: string; files: Record<string, string> } })).find((x) => isCv(x.d.files));
    if (p) { idRef.current = p.id; setCv(parseCv(p.d.files[CV_FILE])); setSaved({ id: p.id, name: p.d.name, cv: parseCv(p.d.files[CV_FILE]) }); } else setSaved(null);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const change = (next: Cv) => {
    setCv(next); setState('Saving…');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => { idRef.current = await client.saveProject({ id: idRef.current, name: 'My CV', files: { [CV_FILE]: JSON.stringify(next), [KIND]: 'cv' } }); setState('Saved on this device'); }, 600);
  };
  const set = <K extends keyof Cv>(k: K, v: Cv[K]) => change({ ...cv, [k]: v });

  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toHtml(cv)], { type: 'text/html' }));
    a.download = `${(cv.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'my-cv').slice(0, 40)}-cv.html`; a.click();
  }
  if (saved === undefined) return <p>Loading…</p>;
  const tips = review(cv, { adult });

  return (
    <>
      <section className="card">
        <p className="msg info" style={{ marginTop: 0 }}>{adult ? '🔒 This stays on your device until you download it. Only include contact details you are happy to give to the people you send it to.' : '🔒 This stays on your device. Do not put your phone number, email or home address on it. A trusted adult can help you share it safely.'}</p>
        <label>Your name (a first name is fine)<input data-testid="cv-name" value={cv.name} maxLength={60} onChange={(e) => set('name', e.target.value)} /></label>
        {adult && <label>Contact (email or phone)<input data-testid="cv-contact" value={cv.contact} maxLength={120} onChange={(e) => set('contact', e.target.value)} /></label>}
        <label>One line about you<input value={cv.headline} maxLength={90} placeholder="Young coder who loves building games" onChange={(e) => set('headline', e.target.value)} /></label>
        <label>About me<textarea rows={4} data-testid="cv-about" value={cv.about} maxLength={600} onChange={(e) => set('about', e.target.value)} /></label>
        <label>Skills (separate with commas)<input data-testid="cv-skills" defaultValue={cv.skills.join(', ')} onBlur={(e) => set('skills', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} /></label>
        {adult && (<>
          <h3>Experience</h3>
          {cv.experience.map((x, i) => (
            <div key={i} className="card" style={{ marginTop: 8 }}>
              <input aria-label="Role" value={x.role} maxLength={60} placeholder="Role, e.g. Shop manager" onChange={(e) => set('experience', cv.experience.map((y, j) => (j === i ? { ...y, role: e.target.value } : y)))} />
              <input aria-label="Where" value={x.where} maxLength={60} placeholder="Where" onChange={(e) => set('experience', cv.experience.map((y, j) => (j === i ? { ...y, where: e.target.value } : y)))} />
              <textarea aria-label="What you did" rows={3} value={x.what} maxLength={300} placeholder="What you did and what changed because of you" onChange={(e) => set('experience', cv.experience.map((y, j) => (j === i ? { ...y, what: e.target.value } : y)))} />
              <button className="danger small" onClick={() => set('experience', cv.experience.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
          {cv.experience.length < 8 && <button className="ghost" data-testid="cv-add-experience" onClick={() => set('experience', [...cv.experience, { role: 'My role', where: '', what: '' }])}>➕ Add experience</button>}
        </>)}
        <h3>Projects</h3>
        {cv.projects.map((p, i) => (
          <div key={i} className="card" style={{ marginTop: 8 }}>
            <input aria-label="Project name" value={p.title} maxLength={60} onChange={(e) => set('projects', cv.projects.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
            <textarea aria-label="What it does" rows={3} value={p.what} maxLength={300} onChange={(e) => set('projects', cv.projects.map((x, j) => (j === i ? { ...x, what: e.target.value } : x)))} />
            <button className="danger small" onClick={() => set('projects', cv.projects.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        {cv.projects.length < 8 && <button className="ghost" data-testid="cv-add-project" onClick={() => set('projects', [...cv.projects, { title: 'My project', what: '' }])}>➕ Add a project</button>}
        <label>{adult ? 'Education and training' : 'School'}<input value={cv.school} maxLength={90} onChange={(e) => set('school', e.target.value)} /></label>
        <label>Interests<input value={cv.interests} maxLength={200} onChange={(e) => set('interests', e.target.value)} /></label>
        <small data-testid="cv-state">{state}</small>
      </section>
      <section className="card" data-testid="cv-tips">
        <h3 style={{ marginTop: 0 }}>{tips.length ? 'Ways to make it better' : '🌟 Looking good!'}</h3>
        <ul style={{ paddingLeft: 18, margin: 0 }}>{tips.map((t, i) => <li key={i} className={t.level === 'privacy' ? 'msg error' : undefined} data-testid={t.level === 'privacy' ? 'cv-privacy' : undefined}>{t.level === 'privacy' ? '🔒 ' : '💡 '}{t.text}</li>)}</ul>
      </section>
      <button onClick={download} data-testid="cv-download">⬇ Download my CV</button>
    </>
  );
}

function Interview() {
  const [i, setI] = useState(0);
  const [show, setShow] = useState(false);
  const [answer, setAnswer] = useState('');
  const q = INTERVIEW[i];
  return (
    <section className="card">
      <p><small>Question {i + 1} of {INTERVIEW.length}</small></p>
      <h3 data-testid="iv-question" style={{ marginTop: 0 }}>{q.q}</h3>
      <textarea rows={4} aria-label="Your practice answer" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type or say your answer out loud first, then write the key points." />
      <div className="row" style={{ marginTop: 8 }}>
        <button className="ghost" onClick={() => setShow(!show)} data-testid="iv-tip-btn">{show ? 'Hide' : 'Show'} a tip</button>
        <button onClick={() => { setI((i + 1) % INTERVIEW.length); setShow(false); setAnswer(''); }} data-testid="iv-next">Next question →</button>
      </div>
      {show && <p className="panel-soft" data-testid="iv-tip">💡 {q.tip}</p>}
      <small>Your answers are not saved or sent anywhere.</small>
    </section>
  );
}
