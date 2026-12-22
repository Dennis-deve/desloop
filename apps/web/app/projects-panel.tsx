'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { API_URL } from '../lib/session';
import { Msg, errText, when } from './ui-bits';

export interface Project { id: string; tool: string; toolName: string; title: string; kind: 'link' | 'code' | 'note'; url: string | null; text: string | null; note: string | null; verified: boolean; createdAt: string }

/** One list used by the learner, the parent and the public showcase page. */
export function ProjectList({ projects, empty }: { projects: Project[]; empty: string }) {
  if (!projects.length) return <p>{empty}</p>;
  return (
    <div className="grid">
      {projects.map((p) => (
        <article key={p.id} className="card" data-testid="project">
          <h4 style={{ margin: 0 }}>{p.title}</h4>
          <p style={{ margin: '4px 0' }}><small>Made in {p.toolName} · {when(p.createdAt)}</small></p>
          {p.verified && <p className="chip" title="We checked that this project exists and is public">✅ Checked</p>}
          {p.kind === 'link' && p.url && <a className="btn-link small" href={p.url} target="_blank" rel="noopener noreferrer nofollow">Open the project ↗</a>}
          {p.kind === 'code' && p.text && <iframe title={p.title} sandbox="" srcDoc={p.text} style={{ width: '100%', height: 140, background: '#fff', border: '2px solid var(--line)', borderRadius: 12 }} />}
          {p.kind === 'note' && p.text && <p style={{ whiteSpace: 'pre-wrap' }}>{p.text}</p>}
          {p.kind === 'link' && p.note && <p style={{ whiteSpace: 'pre-wrap' }}>{p.note}</p>}
        </article>
      ))}
    </div>
  );
}

function ShareBox({ share, onToggle, who }: { share: { enabled: boolean; token: string | null }; onToggle: (on: boolean) => void; who: string }) {
  const link = share.token && typeof window !== 'undefined' ? `${window.location.origin}/showcase/${share.token}` : '';
  return (
    <div className="card" data-testid="share-box">
      <label><input type="checkbox" checked={share.enabled} onChange={(e) => onToggle(e.target.checked)} /> Let anyone with the link see {who} projects</label>
      <p className="note">The page shows project titles and links only. No full name, no age, no school.</p>
      {link && <p>Link: <input readOnly value={link} onFocus={(e) => e.target.select()} style={{ width: '100%' }} data-testid="share-link" /></p>}
    </div>
  );
}

/** The learner's own projects. Adults can share a public page; a child's page is switched on by a parent. */
export function MyProjects() {
  const [list, setList] = useState<Project[] | null>(null);
  const [share, setShare] = useState<{ enabled: boolean; token: string | null; adult: boolean } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('GET', '/projects').then(setList).catch((e) => setError(errText(e)));
    api('GET', '/projects/share').then(setShare).catch(() => undefined);
  }, []);
  const adult = !!share?.adult;
  return (
    <section data-testid="my-projects">
      <h2>🏆 My projects</h2>
      <p>Everything you build in a lesson shows up here, and your {adult ? 'page' : 'parent can see it too'}.</p>
      <Msg error={error} />
      {adult && share && <ShareBox share={share} who="your" onToggle={async (on) => { try { setShare({ ...(await api<{ enabled: boolean; token: string | null }>('PUT', '/projects/share', { enabled: on })), adult: true }); } catch (e) { setError(errText(e)); } }} />}
      {list && <ProjectList projects={list} empty="Nothing here yet. Open a lesson with a practical step and build something." />}
    </section>
  );
}

interface Kid { id: string; name: string; projects: number }
/** For parents: what each child has built, and a switch for a public link. */
export function ParentProjects() {
  const [kids, setKids] = useState<Kid[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [data, setData] = useState<{ projects: Project[]; share: { enabled: boolean; token: string | null } } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api('GET', '/projects/children').then(setKids).catch(() => undefined); }, []);
  async function show(id: string) { setOpen(id); setData(null); try { setData(await api('GET', `/projects/children/${id}`)); } catch (e) { setError(errText(e)); } }
  if (!kids?.length) return null;
  return (
    <section className="card" data-testid="parent-projects">
      <h2 style={{ marginTop: 0 }}>🏆 What your children built</h2>
      <Msg error={error} />
      <p>{kids.map((k) => <button key={k.id} className="ghost small" style={{ marginRight: 8 }} onClick={() => show(k.id)} data-testid={`projects-of-${k.name}`}>{k.name} ({k.projects})</button>)}</p>
      {open && data && (<>
        <ShareBox share={data.share} who="this child's" onToggle={async (on) => { try { const s = await api('PUT', `/projects/children/${open}/share`, { enabled: on }); setData({ ...data, share: s }); } catch (e) { setError(errText(e)); } }} />
        <ProjectList projects={data.projects} empty="No projects yet." />
      </>)}
    </section>
  );
}

/** The public, read-only page behind a share link. */
export function Showcase({ token }: { token: string }) {
  const [d, setD] = useState<{ owner: string; projects: Project[] } | null>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => { fetch(`${API_URL}/projects/showcase/${encodeURIComponent(token)}`).then(async (r) => (r.ok ? setD(await r.json()) : setGone(true))).catch(() => setGone(true)); }, [token]);
  if (gone) return <main className="card" style={{ maxWidth: 720, margin: '24px auto' }}><h1>Page not available</h1><p>This link is switched off or does not exist.</p></main>;
  if (!d) return <main className="card" style={{ maxWidth: 720, margin: '24px auto' }}><p>Loading…</p></main>;
  return (
    <main style={{ maxWidth: 900, margin: '24px auto', padding: '0 16px' }} data-testid="showcase">
      <h1>{d.owner}'s projects</h1>
      <p>Made on desloop Academy.</p>
      <ProjectList projects={d.projects} empty="No projects yet." />
    </main>
  );
}
