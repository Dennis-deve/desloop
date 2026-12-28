'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Msg, errText } from './ui-bits';
import { Section } from './shell';

interface Item { id: string; position: number; part: number; partName: string; title: string; track: string; objective: string; practical: boolean; tools: string[]; status: string; draftId: string | null; review: { passed: boolean; attempts: number; openIssues?: string[] } | null; error: string | null }
interface Plan { id: string; courseId: string; title: string; summary: string; extra: string; running: boolean; brief: { band: string; weeks: number; goal: string }; items: Item[] }
interface Summary { id: string; title: string; courseId: string; total: number; drafted: number; running: boolean }
interface Integrated { parts: { name: string; text: string }[]; user: string }

const LABEL: Record<string, string> = { house_rules: 'House rules', audience: 'Audience', course_context: 'Course context', task: 'The task', tools: 'Tools the model may choose', practical_task: 'Practical instructions', output_contract: 'Output format', founder_instructions: 'Your extra instructions', brief: 'The request' };
const COMPONENTS: [string, string][] = [['course_plan', 'Course plan'], ['lesson', 'Lesson'], ['read', 'Read step'], ['try', 'Try step'], ['quiz', 'Quiz'], ['practical', 'Practical'], ['real_life', 'Real-life text']];

/** Plan a whole course with the planner agent, read every prompt, then write each lesson as a draft for review. */
export function CourseBuilder({ onOpenDraft }: { onOpenDraft: (id: string) => void }) {
  const [list, setList] = useState<Summary[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [form, setForm] = useState({ courseId: '', title: '', goal: '', band: 'all', level: 'beginner', weeks: 6, extra: '' });
  const [extra, setExtra] = useState('');
  const [comp, setComp] = useState('lesson');
  const [itemId, setItemId] = useState('');
  const [prompt, setPrompt] = useState<Integrated | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const loadList = useCallback(async () => { try { setList(await api('GET', '/studio/courses')); } catch (e) { setError(errText(e)); } }, []);
  useEffect(() => { void loadList(); }, [loadList]);
  const open = useCallback(async (id: string) => { try { const p = await api<Plan>('GET', `/studio/courses/${id}`); setPlan(p); setExtra(p.extra); setPrompt(null); } catch (e) { setError(errText(e)); } }, []);
  // While the background writer runs, keep the page fresh.
  useEffect(() => { if (!plan?.running) return; const t = setInterval(() => { void open(plan.id); }, 4000); return () => clearInterval(t); }, [plan?.running, plan?.id, open]);

  async function run(label: string, f: () => Promise<void>) { setError(''); setOk(''); setBusy(label); try { await f(); } catch (e) { setError(errText(e)); } finally { setBusy(''); } }
  const create = () => run('plan', async () => { const p = await api<Plan>('POST', '/studio/courses', { ...form, goal: form.goal || undefined, extra: form.extra || undefined }); setPlan(p); setExtra(p.extra); setOk('The planner wrote the course plan. Read it, then write the lessons.'); await loadList(); });
  const saveExtra = () => run('extra', async () => { if (!plan) return; setPlan(await api('PUT', `/studio/courses/${plan.id}/extra`, { extra })); setOk('Saved. It is added to every prompt for this course.'); });
  const showPrompt = () => run('prompt', async () => { if (!plan) return; setPrompt(await api('POST', `/studio/courses/${plan.id}/prompt`, { component: comp, itemId: itemId || undefined })); });
  const gen = (i: Item) => run(i.id, async () => { await api('POST', `/studio/courses/${plan!.id}/items/${i.id}/generate`); await open(plan!.id); setOk(`"${i.title}" is written as a draft. Review it before it goes live.`); });
  const genAll = () => run('all', async () => { const r = await api<{ started: number }>('POST', `/studio/courses/${plan!.id}/generate-all`); setOk(`Writing ${r.started} lessons in the background. This page updates by itself.`); await open(plan!.id); });

  return (
    <Section title="🧠 Course builder (AI agents)">
      <p style={{ marginTop: 0 }}>Give a brief. The planner agent splits the course into weekly parts with a practical in a real tool each week. The author and reviewer agents then write every lesson, steps, quizzes and practicals included, as <b>drafts</b>. Nothing reaches a learner until you approve it.</p>
      <Msg error={error} ok={ok} />
      {!plan && (<>
        {list.length > 0 && <ul>{list.map((s) => <li key={s.id}><button className="ghost small" onClick={() => open(s.id)}>{s.title}</button> {s.drafted}/{s.total} lessons drafted{s.running ? ' · writing…' : ''}</li>)}</ul>}
        <CurriculumPrompts onPlan={async (p) => { setPlan(p); setExtra(p.extra); setOk('The planner wrote the course plan from the curriculum prompt. Read it, then write the lessons.'); await loadList(); }} onOpen={open} setError={setError} />
        <h3>New course</h3>
        <div className="grid two">
          <label>Course id (letters, numbers, dashes)<input value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value.toLowerCase() })} data-testid="cb-id" /></label>
          <label>Course title<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} data-testid="cb-title" /></label>
          <label>Who is it for<select value={form.band} onChange={(e) => setForm({ ...form, band: e.target.value })}><option value="all">Everyone</option><option value="7-12">Ages 7 to 12</option><option value="13-17">Ages 13 to 17</option><option value="adult">Adults</option></select></label>
          <label>Level<select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}><option value="beginner">Beginner</option><option value="improver">Improver</option><option value="builder">Builder</option></select></label>
          <label>Weeks (each is one part)<input type="number" min={1} max={12} value={form.weeks} onChange={(e) => setForm({ ...form, weeks: Number(e.target.value) })} /></label>
        </div>
        <label>What should learners be able to do at the end?<textarea rows={2} value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} style={{ width: '100%' }} /></label>
        <label>Extra instructions for every prompt (optional)<textarea rows={2} value={form.extra} onChange={(e) => setForm({ ...form, extra: e.target.value })} style={{ width: '100%' }} placeholder="For example: use Ghana cedi prices; always include a mobile-money example." /></label>
        <button onClick={create} disabled={!!busy || form.courseId.length < 3 || form.title.length < 3} data-testid="cb-create">{busy === 'plan' ? 'Planning…' : 'Plan the course'}</button>
      </>)}

      {plan && (<>
        <p><button className="ghost small" onClick={() => { setPlan(null); void loadList(); }}>← All courses</button></p>
        <h3 style={{ marginTop: 0 }}>{plan.title} <small>({plan.courseId} · {plan.brief.band} · {plan.brief.weeks} weeks)</small></h3>
        <p>{plan.summary}</p>
        <p className="note">The course is created switched off. Turn it on in Courses once its lessons are approved.</p>
        {Array.from(new Set(plan.items.map((i) => i.part))).map((part) => (
          <div key={part} className="card">
            <h4 style={{ marginTop: 0 }}>Week {part}: {plan.items.find((i) => i.part === part)!.partName}</h4>
            <ol>{plan.items.filter((i) => i.part === part).map((i) => (
              <li key={i.id} data-testid={`cb-item-${i.position}`}>
                <b>{i.title}</b> <span className="chip">{i.track}</span>{i.practical && <span className="chip good">practical: {i.tools.join(', ')}</span>} <span className="chip">{i.status}</span><br />
                <small>{i.objective}</small>
                {i.review && <><br /><small>{i.review.passed ? '✅ Reviewer passed it' : '⚠️ Reviewer left questions'} after {i.review.attempts} try{i.review.attempts > 1 ? 's' : ''}.{(i.review.openIssues ?? []).map((x, k) => <span key={k}> {x}.</span>)}</small></>}
                {i.error && <><br /><small role="alert">{i.error}</small></>}
                <br />
                {i.draftId && <button className="small" onClick={() => onOpenDraft(i.draftId!)}>Open the draft</button>}{' '}
                <button className="ghost small" disabled={!!busy || i.status === 'generating'} onClick={() => gen(i)}>{busy === i.id ? 'Writing…' : i.draftId ? 'Write again' : 'Write this lesson'}</button>
              </li>))}</ol>
          </div>
        ))}
        <button onClick={genAll} disabled={!!busy || plan.running} data-testid="cb-all">{plan.running ? 'Writing in the background…' : 'Write every lesson not yet drafted'}</button>

        <h3>Prompt integrator</h3>
        <p>This is exactly what the model is told, layer by layer. Add your own instructions and they are applied to every component, last.</p>
        <label>Extra instructions for this course<textarea rows={3} value={extra} onChange={(e) => setExtra(e.target.value)} style={{ width: '100%' }} data-testid="cb-extra" /></label>
        <button className="ghost" onClick={saveExtra} disabled={!!busy || extra === plan.extra}>Save instructions</button>
        <p>
          <label>Component <select value={comp} onChange={(e) => { setComp(e.target.value); setPrompt(null); }} data-testid="cb-comp">{COMPONENTS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>{' '}
          <label>For lesson <select value={itemId} onChange={(e) => { setItemId(e.target.value); setPrompt(null); }}><option value="">(whole course)</option>{plan.items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select></label>{' '}
          <button onClick={showPrompt} disabled={!!busy} data-testid="cb-show-prompt">Show the prompt</button>
        </p>
        {prompt && <div data-testid="cb-prompt">{prompt.parts.map((p) => <details key={p.name} open={p.name === 'task' || p.name === 'founder_instructions'}><summary>{LABEL[p.name] ?? p.name}</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{p.text}</pre></details>)}</div>}
      </>)}
    </Section>
  );
}

interface CurCourse { id: string; title: string; path: string; band: string; weeks: number; summary: string; prompt: string; custom: boolean; planId: string | null; outline: { week: number; title: string; goal: string; tool: string }[] }

/** The curriculum's courses, each with a targeted prompt the admin can read, edit and use to start the builder. */
function CurriculumPrompts({ onPlan, onOpen, setError }: { onPlan: (p: Plan) => Promise<void>; onOpen: (id: string) => Promise<void>; setError: (s: string) => void }) {
  const [courses, setCourses] = useState<CurCourse[]>([]);
  const [id, setId] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => { try { setCourses((await api<{ courses: CurCourse[] }>('GET', '/studio/curriculum')).courses); } catch (e) { setError(errText(e)); } }, [setError]);
  useEffect(() => { void load(); }, [load]);
  const cur = courses.find((c) => c.id === id);
  const pick = (v: string) => { setId(v); setMsg(''); setText(courses.find((c) => c.id === v)?.prompt ?? ''); };
  async function act(label: string, f: () => Promise<void>) { setError(''); setMsg(''); setBusy(label); try { await f(); } catch (e) { setError(errText(e)); } finally { setBusy(''); } }
  const save = () => act('save', async () => { await api('PUT', `/studio/curriculum/${id}/prompt`, { body: text }); await load(); setMsg('Saved. Your version is used from now on.'); });
  const reset = () => act('reset', async () => { const r = await api<{ prompt: string }>('DELETE', `/studio/curriculum/${id}/prompt`); setText(r.prompt); await load(); setMsg('Back to the built-in prompt.'); });
  const start = () => act('start', async () => { if (text !== cur?.prompt) await api('PUT', `/studio/curriculum/${id}/prompt`, { body: text }); await onPlan(await api<Plan>('POST', `/studio/curriculum/${id}/start`)); });
  return (
    <div data-testid="cur-prompts">
      <h3>Build from the curriculum</h3>
      <p className="note">Pick a course. Its targeted prompt is filled in for you. Edit it if you want, then build. The prompt is added to the integrator&apos;s house rules, audience, tools and output format.</p>
      <select value={id} onChange={(e) => pick(e.target.value)} data-testid="cur-pick"><option value="">Choose a course</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.path === 'kids' ? 'Kids' : c.path === 'both' ? 'Kids + adults' : 'Adults'} · {c.title}{c.planId ? ' (planned)' : ''}</option>)}</select>
      {cur && <>
        <ol>{cur.outline.map((w) => <li key={w.week}><b>{w.title}</b> <small>({w.tool})</small></li>)}</ol>
        <label>Targeted prompt {cur.custom && <span className="chip">edited</span>}
          <textarea rows={12} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} style={{ width: '100%' }} data-testid="cur-text" />
        </label>
        <small>{text.length}/2000</small>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <button className="ghost" disabled={!!busy || text.length < 20 || text === cur.prompt} onClick={save} data-testid="cur-save">Save my edit</button>
          <button className="ghost" disabled={!!busy || !cur.custom} onClick={reset}>Reset to built-in</button>
          {cur.planId ? <button disabled={!!busy} onClick={() => act('open', () => onOpen(cur.planId!))}>Open its plan</button> : <button disabled={!!busy || text.length < 20} onClick={start} data-testid="cur-start">{busy === 'start' ? 'Planning…' : 'Build this course'}</button>}
        </div>
        {msg && <p className="note">{msg}</p>}
      </>}
    </div>
  );
}
