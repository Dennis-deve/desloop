'use client';
import { useState } from 'react';
import { api, ApiError } from '../lib/api';
import { Loop } from './mascot';

const IDEAS = [
  { name: 'Quiz master', persona: 'You are a cheerful quiz master. Ask me one easy question about Ghana, then wait for my answer and tell me if I am right.' },
  { name: 'Joke teller', persona: 'You are a funny storyteller who tells short, clean jokes about animals and school.' },
  { name: 'Maths buddy', persona: 'You are a patient maths buddy. Never give the answer straight away. Give me one hint at a time.' },
];

/** Learners write instructions for an AI helper and see how the words they choose change what it says. */
export function AiStudio({ onExit }: { onExit: () => void }) {
  const [persona, setPersona] = useState(IDEAS[0].persona);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<{ text: string; degraded: boolean } | null>(null);
  const [error, setError] = useState('');

  async function send() {
    if (!message.trim() || busy) return;
    setError(''); setBusy(true);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) throw new ApiError(0, 'AI Studio needs the internet. Your lessons and the coding lab still work offline.');
      setReply(await api<{ text: string; degraded: boolean }>('POST', '/ai-studio/chat', { persona, message }));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429 ? 'Slow down a little. Try again in a minute.' : (e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <>
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>🤖 AI Studio</h2>
      <section className="card reallife">
        <h3>🌍 Why this matters</h3>
        <p style={{ margin: 0 }}>Chatbots in banks, shops and phones are told what to do with written instructions, just like these. Learning to write clear instructions is one of the most useful skills for working with AI.</p>
      </section>

      <section className="card">
        <h3 style={{ marginTop: 0 }}>1. Tell your helper who it is</h3>
        <div className="row" style={{ marginBottom: 8 }}>
          {IDEAS.map((i) => <button key={i.name} className="ghost small" onClick={() => setPersona(i.persona)}>{i.name}</button>)}
        </div>
        <textarea aria-label="Instructions for your helper" data-testid="persona" rows={4} maxLength={600} value={persona} onChange={(e) => setPersona(e.target.value)} />
        <small>{persona.length} of 600 letters. Try changing one word, then ask the same thing again.</small>

        <h3>2. Say something to it</h3>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input aria-label="Your message" data-testid="ai-message" value={message} maxLength={400} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} placeholder="Hello!" />
          <button onClick={send} disabled={busy || !message.trim()} data-testid="ai-send">{busy ? 'Thinking…' : 'Send'}</button>
        </div>
        {error && <p role="alert" className="msg error">{error}</p>}
        {reply && (
          <div className="mentor-row" data-testid="ai-reply">
            <Loop size={56} mood={reply.degraded ? 'think' : 'cheer'} />
            <div className="bubble">{reply.text}</div>
          </div>
        )}
        <p className="panel-soft" style={{ marginBottom: 0 }}><small>Your helper is kind and safe. It will not share personal details or do unsafe things, whatever the instructions say.</small></p>
      </section>
    </>
  );
}
