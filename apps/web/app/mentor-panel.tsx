'use client';
import { useState } from 'react';
import { askMentor, type MentorReply, type Topic } from '../lib/mentor';
import { Loop } from './mascot';

interface Props { agent: 'mentor' | 'coach'; topic?: Topic; lessonId?: string; getCode?: () => string }

export function MentorPanel({ agent, topic, lessonId, getCode }: Props) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<MentorReply | null>(null);

  // Voice uses the device's own speech tools, so nothing is sent anywhere and it works offline where the device allows.
  const SR: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined;
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [listening, setListening] = useState(false);
  function listen() {
    if (!SR || listening) return;
    const r = new SR();
    r.lang = 'en-GB';
    r.onresult = (e: any) => setQuestion((q) => `${q} ${e.results[0][0].transcript}`.trim().slice(0, 600));
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    setListening(true);
    r.start();
  }
  const readAloud = (text: string) => { if (!canSpeak) return; window.speechSynthesis.cancel(); window.speechSynthesis.speak(new SpeechSynthesisUtterance(text)); };

  async function ask() {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    const code = agent === 'coach' ? getCode?.() : undefined;
    setReply(await askMentor({ question: q, agent, topic, lessonId, code }));
    setBusy(false);
  }

  if (!open) return <button className="ghost" onClick={() => setOpen(true)} data-testid="open-mentor" style={{ marginTop: 16 }}>💬 {agent === 'coach' ? 'Ask the coach about my code' : 'Ask the mentor'}</button>;

  return (
    <section aria-label="Mentor" className="card">
      <div className="mentor-row" style={{ marginTop: 0 }}>
        <Loop size={56} mood={busy ? 'think' : 'happy'} />
        <label style={{ flex: 1 }}>
          {agent === 'coach' ? 'What is going wrong?' : 'What are you stuck on?'}
          <textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} maxLength={600} data-testid="mentor-question" />
        </label>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <button onClick={ask} disabled={busy || !question.trim()} data-testid="mentor-send">{busy ? 'Thinking…' : 'Ask'}</button>
        {SR && <button className="ghost" onClick={listen} disabled={listening} data-testid="mentor-mic" aria-label="Speak your question">{listening ? '🎤 Listening…' : '🎤 Speak'}</button>}
        <button className="ghost" onClick={() => setOpen(false)}>Close</button>
      </div>
      {reply && (
        <div role="status" data-testid="mentor-reply" className="bubble" style={{ marginTop: 12 }}>
          {reply.offline && <small>You are offline or the mentor is busy. Here is a hint saved on your device.<br /></small>}
          {!reply.offline && reply.degraded && !reply.safety && <small>The mentor is resting. Here is a hint for now.<br /></small>}
          {reply.text}
          {canSpeak && <div><button className="ghost small" onClick={() => readAloud(reply.text)} data-testid="mentor-read">🔊 Read aloud</button></div>}
        </div>
      )}
    </section>
  );
}
