'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { API_URL, getAccessToken } from '../lib/session';
import { parseScript, wrap, type Scene } from '../lib/script-scenes';

const VW = 1280, VH = 720, FPS = 30;
const THEMES = [['#4f46e5', '#7c3aed'], ['#0ea5e9', '#4f46e5'], ['#059669', '#0ea5e9'], ['#db2777', '#7c3aed'], ['#f59e0b', '#db2777']];
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** Draws one frame. `t` is seconds into the scene. Everything is drawn with the canvas, so what you see is exactly what is recorded. */
function draw(ctx: CanvasRenderingContext2D, scenes: Scene[], i: number, t: number, title: string) {
  const s = scenes[i]; const [a, b] = THEMES[i % THEMES.length];
  const g = ctx.createLinearGradient(0, 0, VW, VH); g.addColorStop(0, a); g.addColorStop(1, b); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.arc(160 + k * 220 + Math.sin(t + k) * 18, 120 + (k % 3) * 220 + Math.cos(t * 0.8 + k) * 18, 70 + k * 6, 0, Math.PI * 2); ctx.fill(); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const pop = ease(t / 0.6); ctx.save(); ctx.translate(VW / 2, 240); ctx.scale(0.4 + 0.6 * pop, 0.4 + 0.6 * pop); ctx.translate(0, Math.sin(t * 2.2) * 6);
  ctx.font = '170px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; ctx.globalAlpha = pop; ctx.fillText(s.emoji, 0, 0); ctx.restore(); ctx.globalAlpha = 1;
  const fade = ease((t - 0.3) / 0.6);
  ctx.fillStyle = `rgba(255,255,255,${fade})`; ctx.font = '700 56px system-ui,Segoe UI,Arial,sans-serif';
  const lines = wrap(s.kind === 'hook' ? title : s.onScreen, 30).slice(0, 3);
  lines.forEach((l, k) => ctx.fillText(l, VW / 2, 420 + k * 64 - (lines.length - 1) * 32 + 20 - (1 - fade) * 24));
  if (s.kind === 'scene' || s.kind === 'try') { ctx.font = '600 28px system-ui,Arial,sans-serif'; ctx.fillStyle = `rgba(255,255,255,${0.75 * fade})`; ctx.fillText(s.kind === 'try' ? 'YOUR TURN' : s.title.toUpperCase(), VW / 2, 70); }
  // caption bar: the narration, so the video also works with the sound off
  const cap = wrap(s.narration, 70).slice(0, 3); ctx.fillStyle = 'rgba(15,23,42,0.62)'; ctx.fillRect(0, VH - 40 - cap.length * 34, VW, 40 + cap.length * 34);
  ctx.fillStyle = '#fff'; ctx.font = '500 26px system-ui,Arial,sans-serif'; cap.forEach((l, k) => ctx.fillText(l, VW / 2, VH - 20 - (cap.length - 1 - k) * 34 - 12));
  ctx.textAlign = 'left'; ctx.font = '700 22px system-ui,Arial,sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText('desloop ACADEMY', 28, 36);
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(0, VH - 6, VW, 6); ctx.fillStyle = '#fff'; ctx.fillRect(0, VH - 6, VW * Math.min(1, (i + Math.min(1, t / s.seconds)) / scenes.length), 6);
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Turns a script into a real video: animated scenes, captions and a voice. Plays in the page, and can be downloaded as a video file. */
export function VideoStudio({ script, title, ageBand }: { script: string; title: string; ageBand: string }) {
  const scenes = useMemo(() => parseScript(script), [script]);
  const canvas = useRef<HTMLCanvasElement | null>(null); const stop = useRef(false);
  const [mode, setMode] = useState<'idle' | 'play' | 'record'>('idle'); const [now, setNow] = useState(0); const [msg, setMsg] = useState(''); const [url, setUrl] = useState('');
  const total = scenes.reduce((n, s) => n + s.seconds, 0);
  useEffect(() => () => { stop.current = true; window.speechSynthesis?.cancel(); }, []);
  useEffect(() => { const c = canvas.current; if (c && scenes.length) draw(c.getContext('2d')!, scenes, 0, 1, title); }, [scenes, title]);

  /** Plays every scene. With `rec`, a recorder watches the canvas (and the voice audio, when the voice server gave us some). */
  async function run(record: boolean) {
    const c = canvas.current; if (!c || !scenes.length) return;
    const ctx = c.getContext('2d')!; stop.current = false; setMsg(''); setUrl(''); setMode(record ? 'record' : 'play'); setNow(0);
    let recorder: MediaRecorder | null = null; const chunks: Blob[] = []; let ac: AudioContext | null = null; let sink: MediaStreamAudioDestinationNode | null = null; let voiced = false;
    const buffers: (AudioBuffer | null)[] = scenes.map(() => null);
    try {
      if (record) {
        if (typeof MediaRecorder === 'undefined' || !c.captureStream) { setMsg('This browser cannot record video. Try Chrome, Edge or Firefox.'); return; }
        // Real narration for the file: ask the voice server for each scene. If none is switched on, the video is silent but has captions.
        ac = new AudioContext(); sink = ac.createMediaStreamDestination();
        setMsg('Asking the voice for each scene…'); const token = await getAccessToken();
        for (let k = 0; k < scenes.length && !stop.current; k++) {
          try {
            const r = await fetch(`${API_URL}/assist/video/speak`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ text: scenes[k].narration.slice(0, 600) }) });
            if (!r.ok) break; buffers[k] = await ac.decodeAudioData(await r.arrayBuffer());
          } catch { break; }
        }
        voiced = buffers.every(Boolean);
        const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
        const stream = c.captureStream(FPS); if (voiced) sink.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 3_000_000 }); recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); }; recorder.start(500);
        setMsg(voiced ? 'Recording with the narrator’s voice…' : 'No voice server is switched on, so this video will have captions but no sound. Play it live to hear the browser voice.');
      }
      let elapsed = 0;
      for (let i = 0; i < scenes.length && !stop.current; i++) {
        const s = scenes[i]; let dur = s.seconds; const buf = buffers[i]; if (buf) dur = Math.max(dur, buf.duration + 0.6);
        let speechDone = true;
        if (buf && ac && sink) { const src = ac.createBufferSource(); src.buffer = buf; src.connect(sink); src.start(); }
        else if (!record && 'speechSynthesis' in window) {
          speechDone = false; const u = new SpeechSynthesisUtterance(s.narration); u.rate = ageBand === '7-12' ? 0.9 : 1; u.onend = u.onerror = () => { speechDone = true; };
          window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
        }
        const t0 = performance.now();
        while (!stop.current) {
          const t = (performance.now() - t0) / 1000; draw(ctx, scenes, i, t, title); setNow(elapsed + Math.min(t, dur));
          if (t >= dur && speechDone) break; if (t >= dur + 12) break; // never hang if the browser's voice never reports the end
          await wait(1000 / FPS);
        }
        elapsed += dur;
      }
      if (recorder) {
        await wait(400); await new Promise<void>((res) => { recorder!.onstop = () => res(); recorder!.stop(); });
        if (!stop.current && chunks.length) { setUrl(URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))); setMsg(voiced ? 'Your video is ready. It has the narrator’s voice.' : 'Your video is ready. It has captions and no sound, because no voice server is switched on.'); }
      }
    } catch (e) { setMsg(`The video stopped: ${(e as Error).message || 'something went wrong'}`); }
    finally { window.speechSynthesis?.cancel(); ac?.close().catch(() => undefined); setMode('idle'); }
  }

  if (!scenes.length) return <p className="note" data-testid="video-empty">The script could not be split into scenes, so there is nothing to show yet.</p>;
  const busy = mode !== 'idle';
  return (
    <div data-testid="video-studio">
      <canvas ref={canvas} width={VW} height={VH} style={{ width: '100%', maxWidth: 640, borderRadius: 12, background: '#1e1b4b', display: 'block' }} aria-label="Video preview" data-testid="video-canvas" />
      <p className="note" data-testid="video-info">{scenes.length} scenes, about {Math.round(total)} seconds{busy ? ` (${Math.round(now)} s)` : ''}.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button onClick={() => run(false)} disabled={busy} data-testid="video-play">▶ Play with voice</button>
        <button className="ghost" onClick={() => run(true)} disabled={busy} data-testid="video-record">⬇ Make video file</button>
        {busy && <button className="ghost" onClick={() => { stop.current = true; }} data-testid="video-stop">Stop</button>}
        {url && <a className="btn-link" href={url} download={`${title.replace(/[^A-Za-z0-9 ._-]+/g, '').trim() || 'lesson'}.webm`} data-testid="video-download">Download the video (.webm)</a>}
      </div>
      {msg && <p className="note" role="status" data-testid="video-msg">{msg}</p>}
      {url && <video src={url} controls style={{ width: '100%', maxWidth: 640, borderRadius: 12, marginTop: 8 }} data-testid="video-result" />}
    </div>
  );
}
