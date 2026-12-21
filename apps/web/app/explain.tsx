'use client';
import { useState } from 'react';
import { askMentor, type MentorReply, type Topic } from '../lib/mentor';
import type { Lesson } from '../lib/content';
import { Loop } from './mascot';

/** The lesson's own real-life text. Written by people, always available, even offline. */
export function RealLifeFacts({ lesson }: { lesson: Lesson }) {
  const r = lesson.realLife;
  return (
    <dl data-testid="reallife-facts">
      <div><dt>What it is</dt><dd>{r.whatItIs}</dd></div>
      <div><dt>What it does</dt><dd>{r.whatItDoes}</dd></div>
      <div><dt>Where you see it</dt><dd><ul style={{ margin: 0 }}>{r.whereUsed.map((w) => <li key={w}>{w}</li>)}</ul></dd></div>
      <div><dt>You could build</dt><dd>{r.youCouldBuild}</dd></div>
    </dl>
  );
}

/** Asks the AI to explain the idea for this learner's age. The authored text is the fallback, so there is always an answer. */
export function ExplainButton({ lesson, stepIndex, label = 'Explain it to me' }: { lesson: Lesson; stepIndex?: number; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<MentorReply | null>(null);

  async function go() {
    if (busy) return;
    setBusy(true);
    const r = await askMentor({ agent: 'explain', lessonId: lesson.id, stepIndex, topic: lesson.track as Topic });
    // Offline, the device has no AI. Show the lesson's own words rather than a generic hint.
    if (r.offline) {
      const real = lesson.realLife;
      setReply({ ...r, source: 'lesson', text: `What it is: ${real.whatItIs}\nWhat it does: ${real.whatItDoes}\nWhere you see it: ${real.whereUsed.join(', ')}.\nYou could build: ${real.youCouldBuild}` });
    } else setReply(r);
    setBusy(false);
  }

  return (
    <div style={{ marginTop: 12 }}>
      <button className="ghost" onClick={go} disabled={busy} data-testid="explain-open">{busy ? 'Thinking…' : `✨ ${label}`}</button>
      {reply && (
        <div className="mentor-row" data-testid="explain-reply">
          <Loop size={56} mood="cheer" />
          <div className="bubble">
            {reply.source === 'lesson' && <small>Here is what your lesson says.<br /></small>}
            {reply.text}
          </div>
        </div>
      )}
    </div>
  );
}
