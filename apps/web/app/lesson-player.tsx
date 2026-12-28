'use client';
import { useEffect, useRef, useState } from 'react';
import type { SyncClient } from '@desloop/sync-client';
import { getLesson, type Lesson, type Step } from '../lib/content';
import { ContentRequestError } from '../lib/content-fetch';
import { checkExercise } from '../lib/exercise-check';
import { MentorPanel } from './mentor-panel';
import { ExplainButton, RealLifeFacts } from './explain';
import { Loop } from './mascot';
import type { Topic } from '../lib/mentor';
import { videoEmbed } from '../lib/video';
import { useModules } from '../lib/modules';
import { api } from '../lib/api';
import type { Tool } from './tools-panel';
import type { PracticalOption } from '../lib/content';

interface Props { client: SyncClient; lessonId: string; onExit: () => void }

const CONFETTI = ['#ff6b4a', '#2f9bff', '#f5b700', '#1fb57a', '#6c4cf1', '#ff8fa3'];

export function LessonPlayer({ client, lessonId, onExit }: Props) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false);
  const mods = useModules();

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const l = await getLesson(lessonId);
        const p = await client.getProgress(lessonId);
        if (!live) return;
        setLesson(l);
        setIndex(p?.completed ? 0 : Math.min(p?.furthestStep ?? 0, l.steps.length - 1)); // resume where the learner stopped
      } catch (err) {
        if (live) setError(err instanceof ContentRequestError
          ? err.status === 403 ? 'This lesson is locked for your account.'
            : err.status === 401 ? 'Your session has expired. Please sign in again.'
              : err.status === 404 ? 'This lesson is no longer available.'
                : 'Could not open this lesson. Please try again.'
          : 'This lesson is not saved on this device yet. Connect once to download it.');
      }
    })();
    return () => { live = false; };
  }, [client, lessonId]);

  if (error) return <><button onClick={onExit}>Back</button><p role="alert" className="msg error">{error}</p></>;
  if (!lesson || index === null) return <p className="msg info">Loading your lesson…</p>;

  if (done) return <Celebration lesson={lesson} onExit={onExit} explain={mods.has('ai-mentor')} />;

  const step = lesson.steps[index];
  const last = index === lesson.steps.length - 1;

  async function finishStep() {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    try {
      await client.recordProgress(lessonId, index! + 1, last);
      if (last) setDone(true);
      else setIndex(index! + 1);
    } catch {
      setSaveError('Could not save your progress on this device. Check your device storage and try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <div className="row between">
        <button className="ghost small" onClick={onExit} disabled={saving}>← Back to lessons</button>
        <span className={`chip track-badge ${lesson.track}`}>{lesson.track}</span>
      </div>
      <h2 style={{ marginBottom: 0 }}>{lesson.title}</h2>
      <p data-testid="step-counter" style={{ margin: '4px 0 0', color: 'var(--ink-soft)', fontWeight: 700 }}>Step {index + 1} of {lesson.steps.length}</p>
      <div className="dots" aria-hidden>
        {lesson.steps.map((_, i) => <i key={i} className={i < index ? 'done' : i === index ? 'now' : ''} />)}
      </div>

      <section className="card">
        {step.type === 'read' && (
          <>
            <h3 style={{ marginTop: 0 }}>{step.title}</h3>
            <p style={{ whiteSpace: 'pre-wrap' }}>{step.body}</p>
            <button onClick={finishStep} disabled={saving}>{saving ? 'Saving…' : last ? 'Finish' : 'Next'}</button>
          </>
        )}
        {step.type === 'video' && <VideoStep key={index} step={step} onDone={finishStep} last={last} saving={saving} />}
        {step.type === 'practical' && <PracticalStep key={index} step={step} lessonId={lessonId} index={index} onDone={finishStep} last={last} saving={saving} />}
        {step.type === 'try' && <TryStep key={index} step={step} onDone={finishStep} last={last} saving={saving} />}
        {step.type === 'quiz' && (
          <QuizStep
            key={index}
            step={step}
            onAttempt={(choice, right) => client.recordQuizAttempt({ quizId: `${lessonId}:${index}`, score: right ? 100 : 0, answers: [choice] })}
            onDone={finishStep}
            last={last}
            saving={saving}
          />
        )}
        {saveError && <p role="alert" className="msg error">{saveError}</p>}
      </section>

      {step.type !== 'quiz' && (
        <section className="card reallife" data-testid="why-card">
          <h3>🌍 Why this matters</h3>
          <p style={{ margin: 0 }}>{step.why}</p>
          {mods.has('ai-mentor') && <ExplainButton lesson={lesson} stepIndex={index} />}
        </section>
      )}

      {mods.has('ai-mentor') && <MentorPanel agent="mentor" lessonId={lessonId} topic={lesson.track as Topic} />}
    </>
  );
}

function Celebration({ lesson, onExit, explain }: { lesson: Lesson; onExit: () => void; explain: boolean }) {
  return (
    <>
      <section className="card celebrate" data-testid="lesson-done">
        <div className="confetti" aria-hidden>
          {Array.from({ length: 28 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${(i % 7) * 0.12}s` }} />
          ))}
        </div>
        <div className="pop"><Loop size={120} mood="cheer" className="bob" /></div>
        <h2>You finished “{lesson.title}”!</h2>
        <p>Great work. Here is what you can do with it in the real world.</p>
      </section>
      <section className="card reallife">
        <h3>🌍 In real life</h3>
        <RealLifeFacts lesson={lesson} />
        {explain && <ExplainButton lesson={lesson} label="Explain it all to me" />}
      </section>
      <div style={{ marginTop: 16 }}>
        <button onClick={onExit} data-testid="back-to-lessons">Back to lessons</button>
      </div>
    </>
  );
}

function TryStep({ step, onDone, last, saving }: { step: Extract<Step, { type: 'try' }>; onDone: () => void; last: boolean; saving: boolean }) {
  const [code, setCode] = useState(step.starter);
  const [checked, setChecked] = useState<null | { passed: boolean; missing: string[] }>(null);
  return (
    <>
      <h3 style={{ marginTop: 0 }}>✏️ {step.title}</h3>
      <p>{step.instructions}</p>
      <textarea className="code" aria-label="Your code" value={code} onChange={(e) => { setCode(e.target.value); setChecked(null); }} rows={7} spellCheck={false} disabled={saving} />
      {/* sandbox="" blocks scripts, forms and navigation, so learner code cannot touch the app or the account. */}
      <iframe title="Preview" sandbox="" srcDoc={code} style={{ width: '100%', height: 140, background: '#fff', border: '2px solid var(--line)', borderRadius: 12, marginTop: 10 }} />
      <div style={{ marginTop: 10 }}>
        {checked?.passed ? (
          <><p role="status" className="msg ok pop">🎉 Well done! Your code passed this exercise's checks. Check the preview too.</p><button onClick={onDone} disabled={saving}>{saving ? 'Saving…' : last ? 'Finish' : 'Next'}</button></>
        ) : (
          <button onClick={() => setChecked(checkExercise(step.mustContain, code, step.validation))}>Check my code</button>
        )}
        {checked && !checked.passed && (
          <div role="alert" className="msg error">
            <p>Not quite yet. Look for these missing words or tags:</p>
            <ul>{checked.missing.map((item, i) => <li key={i}><code>{item}</code></li>)}</ul>
          </div>
        )}
      </div>
    </>
  );
}

function QuizStep({ step, onAttempt, onDone, last, saving }: { step: Extract<Step, { type: 'quiz' }>; onAttempt: (choice: string, right: boolean) => Promise<unknown>; onDone: () => void; last: boolean; saving: boolean }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [attemptSaving, setAttemptSaving] = useState(false);
  const [attemptError, setAttemptError] = useState('');
  const attemptSavingRef = useRef(false);
  const right = picked === step.answer;

  async function choose(choice: string, index: number) {
    if (attemptSavingRef.current || right) return;
    attemptSavingRef.current = true;
    setAttemptSaving(true);
    setAttemptError('');
    try {
      await onAttempt(choice, index === step.answer);
      setPicked(index);
    } catch {
      setAttemptError('Could not save your answer on this device. Check your device storage and try again.');
    } finally {
      attemptSavingRef.current = false;
      setAttemptSaving(false);
    }
  }

  return (
    <>
      <h3 style={{ marginTop: 0 }}>🤔 {step.question}</h3>
      <div className="stack">
        {step.choices.map((c, i) => (
          <button key={i} className={`choice ${picked === i ? (right ? 'right' : 'wrong') : ''}`} disabled={right || attemptSaving || saving} onClick={() => void choose(c, i)}>{c}</button>
        ))}
      </div>
      {picked !== null && (
        <p role="status" className={`msg ${right ? 'ok' : 'error'}`}>{right ? `Correct! ${step.explain}` : 'Not this one. Try again.'}</p>
      )}
      {attemptSaving && <p role="status">Saving your answer…</p>}
      {attemptError && <p role="alert" className="msg error">{attemptError}</p>}
      {right && <button onClick={onDone} disabled={saving}>{saving ? 'Saving…' : last ? 'Finish' : 'Next'}</button>}
    </>
  );
}

function VideoStep({ step, onDone, last, saving }: { step: Extract<Step, { type: 'video' }>; onDone: () => void; last: boolean; saving: boolean }) {
  const embed = videoEmbed(step.url);
  const [online, setOnline] = useState(true);
  useEffect(() => { setOnline(navigator.onLine); const f = () => setOnline(navigator.onLine); window.addEventListener('online', f); window.addEventListener('offline', f); return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); }; }, []);
  return (
    <>
      <h3 style={{ marginTop: 0 }}>🎬 {step.title}</h3>
      {embed && online ? (
        embed.kind === 'iframe'
          ? <iframe data-testid="video-frame" title={step.title} src={embed.src} sandbox="allow-scripts allow-same-origin allow-presentation" allow="fullscreen" referrerPolicy="no-referrer" loading="lazy" style={{ width: '100%', aspectRatio: '16 / 9', border: 0, borderRadius: 12 }} />
          : <video data-testid="video-file" controls preload="none" src={embed.src} style={{ width: '100%', borderRadius: 12 }} />
      ) : <p className="note" data-testid="video-offline">No connection, so the video can't play. Read the transcript below instead.</p>}
      <details open={!online || !embed} style={{ margin: '12px 0' }}>
        <summary>Read instead (transcript)</summary>
        <p style={{ whiteSpace: 'pre-wrap' }} data-testid="video-transcript">{step.transcript}</p>
      </details>
      <button onClick={onDone} disabled={saving}>{saving ? 'Saving…' : last ? 'Finish' : 'Next'}</button>
    </>
  );
}

function PracticalStep({ step, lessonId, index, onDone, last, saving }: { step: Extract<Step, { type: 'practical' }>; lessonId: string; index: number; onDone: () => void; last: boolean; saving: boolean }) {
  const [tools, setTools] = useState<Tool[] | null>(null);
  const [online, setOnline] = useState(true);
  const [pick, setPick] = useState(0);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [code, setCode] = useState('');
  const [saved, setSaved] = useState<{ verified: boolean; feedback?: string | null } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setOnline(navigator.onLine); const f = () => setOnline(navigator.onLine); window.addEventListener('online', f); window.addEventListener('offline', f); return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); }; }, []);
  useEffect(() => { api('GET', '/integrations/tools').then((d) => setTools(d.tools)).catch(() => setTools([])); }, []);
  // Only options this learner's age may use. The built-in editor is always allowed.
  const options: PracticalOption[] = step.options.filter((o) => o.tool === 'inapp' || tools?.some((t) => t.key === o.tool));
  const opt = options[Math.min(pick, options.length - 1)];
  const tool = opt && opt.tool !== 'inapp' ? tools?.find((t) => t.key === opt.tool) : undefined;
  useEffect(() => { if (opt?.tool === 'inapp') setCode(opt.starter ?? ''); }, [opt?.tool, pick]); // eslint-disable-line react-hooks/exhaustive-deps
  // The circuit lab saves straight to this lesson. Look for that project when the learner comes back, so the step can be finished.
  const isCircuit = tool?.key === 'circuit-lab';
  useEffect(() => {
    if (!isCircuit) return;
    const check = () => api('GET', `/projects/lesson/${lessonId}`).then((d) => { const list = (d?.projects ?? d ?? []) as { text?: string | null; verified?: boolean }[]; if (Array.isArray(list) && list.some((p) => (p.text ?? '').includes('desloop-circuit:'))) setSaved((s) => s ?? { verified: false }); }).catch(() => undefined);
    check(); window.addEventListener('focus', check); document.addEventListener('visibilitychange', check);
    return () => { window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [isCircuit, lessonId]);
  const openHref = tool ? `${tool.newProjectUrl ?? tool.url}${isCircuit ? `?lesson=${encodeURIComponent(lessonId)}&step=${index}` : ''}` : '';
  const canLink = !!tool && !!tool.shareHint && /link|address/i.test(tool.shareHint);

  async function save() {
    if (!opt) return;
    setError(''); setBusy(true);
    try {
      if (opt.tool === 'inapp') {
        const missing = (opt.mustContain ?? []).filter((w) => !code.toLowerCase().includes(w.toLowerCase()));
        if (missing.length) { setError(`Not quite yet. Your code needs: ${missing.join(', ')}`); return; }
      }
      const body: Record<string, unknown> = { tool: opt.tool, title: title.trim() || step.title, lessonId, stepIndex: index };
      if (opt.tool === 'inapp') body.code = code; else if (url.trim()) body.url = url.trim(); else body.note = note;
      if (opt.tool !== 'inapp' && url.trim() && note.trim()) body.note = note;
      setSaved(await api('POST', '/projects', body));
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div data-testid="practical">
      <h3 style={{ marginTop: 0 }}>🛠️ {step.title}</h3>
      <p>{step.brief}</p>
      {tools === null && <p className="note">Loading tools…</p>}
      {options.length > 1 && (
        <p role="group" aria-label="Choose a tool">
          {options.map((o, i) => <button key={o.tool} className={i === pick ? '' : 'ghost'} style={{ marginRight: 8 }} onClick={() => { setPick(i); setError(''); setSaved(null); }} data-testid={`pick-${o.tool}`}>{o.tool === 'inapp' ? 'Use the desloop editor' : tools?.find((t) => t.key === o.tool)?.name ?? o.tool}</button>)}
        </p>
      )}
      {opt && (<>
        <h4>How to do this in {opt.tool === 'inapp' ? 'the desloop editor' : tool?.name}</h4>
        <ol>{opt.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        {tool?.guide && <details><summary>New to {tool.name}? How to use it</summary><ol>{tool.guide.map((g, i) => <li key={i}>{g}</li>)}</ol></details>}
        {tool?.note && <p className="note">{tool.note}</p>}
        <p><b>Bring back:</b> {opt.deliverable}</p>

        {tool && <p><a className="btn-link" href={openHref} target="_blank" rel="noopener noreferrer" data-testid="open-tool">Open {tool.name} ↗</a></p>}

        {opt.tool === 'inapp' ? (<>
          <textarea className="code" aria-label="Your code" value={code} onChange={(e) => setCode(e.target.value)} rows={7} spellCheck={false} />
          <iframe title="Preview" sandbox="" srcDoc={code} style={{ width: '100%', height: 140, background: '#fff', border: '2px solid var(--line)', borderRadius: 12, marginTop: 10 }} />
        </>) : (<>
          {canLink && <label>Project link<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" data-testid="project-url" style={{ width: '100%' }} /></label>}
          {tool?.shareHint && <p className="note">{tool.shareHint}</p>}
          <label>{canLink ? 'What did you make? (optional)' : 'What did you do and learn?'}<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} style={{ width: '100%' }} /></label>
        </>)}
        <label>Name your project<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder={step.title} style={{ width: '100%' }} /></label>

        {saved ? (
          <><p role="status" className="msg ok pop" data-testid="project-saved">🎉 Saved to your projects{saved.verified ? ' and checked' : ''}. {saved.verified ? '' : 'Your parent or teacher can still see it.'}</p>{saved.feedback && <p className="card" data-testid="practical-feedback">🤖 <b>Mentor says:</b> {saved.feedback}</p>}<button onClick={onDone} disabled={saving}>{saving ? 'Saving…' : last ? 'Finish' : 'Next'}</button></>
        ) : (
          <button onClick={save} disabled={busy || !online} data-testid="save-project">{busy ? 'Saving…' : 'Save my project'}</button>
        )}
        {!online && !saved && <p className="note" data-testid="practical-offline">You are offline. Your work is only on this screen and will be lost if you leave. Connect to save it, or carry on without saving.</p>}
        {!online && !saved && <button className="ghost" onClick={onDone} disabled={saving}>Carry on without saving</button>}
        {error && <p role="alert" className="msg error">{error}</p>}
      </>)}
    </div>
  );
}
