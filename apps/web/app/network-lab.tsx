'use client';
import { useEffect, useRef, useState } from 'react';
import { CHALLENGES, route, sameCable, type Cable, type Challenge } from '../lib/network';

const KEY = 'desloop.network.done';
const doneIds = (): number[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };

/** Lay cables between devices and send a packet. Runs on the device. */
export function NetworkLab({ onExit }: { onExit: () => void }) {
  const [ch, setCh] = useState<Challenge | null>(null);
  const [done, setDone] = useState<number[]>(() => doneIds());
  if (!ch) {
    return (
      <>
        <button className="ghost small" onClick={onExit}>← Back to lessons</button>
        <h2>🌐 Network lab</h2>
        <p>Connect devices with cables, then send a packet and watch the road it takes. This is how the internet moves every message, video and lesson.</p>
        <ul className="grid two">
          {CHALLENGES.map((c) => (
            <li key={c.id} className="card" style={{ marginTop: 0 }}>
              <h3 style={{ margin: 0 }}>{done.includes(c.id) ? '✅' : '🔹'} {c.id}. {c.name}</h3>
              <p style={{ margin: '6px 0 10px' }}>{c.hint}</p>
              <button onClick={() => setCh(c)} data-testid={`net-level-${c.id}`}>{done.includes(c.id) ? 'Play again' : 'Play'}</button>
            </li>
          ))}
        </ul>
      </>
    );
  }
  return <Board key={ch.id} ch={ch} onBack={() => { setDone(doneIds()); setCh(null); }} />;
}

function Board({ ch, onBack }: { ch: Challenge; onBack: () => void }) {
  const [cables, setCables] = useState<Cable[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dot, setDot] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  const by = (id: string) => ch.devices.find((d) => d.id === id)!;

  function tap(id: string) {
    setMsg(null);
    if (!sel) return setSel(id);
    if (sel === id) return setSel(null);
    setCables((cs) => cs.some((c) => sameCable(c, sel, id)) ? cs.filter((c) => !sameCable(c, sel, id)) : cs.length >= ch.maxCables ? cs : [...cs, [sel, id]]);
    setSel(null);
  }
  function send() {
    const r = ch.check(cables);
    const path = route(cables, ch.from, ch.to);
    if (timer.current) clearInterval(timer.current);
    if (path) {
      let i = 0; setDot(path[0]);
      timer.current = setInterval(() => { i++; if (i >= path.length) { if (timer.current) clearInterval(timer.current); setDot(null); setMsg({ ok: r.ok, text: r.message }); if (r.ok) { try { localStorage.setItem(KEY, JSON.stringify([...new Set([...doneIds(), ch.id])])); } catch { /* ignore */ } } } else setDot(path[i]); }, 400);
    } else { setDot(null); setMsg({ ok: false, text: r.message }); }
  }
  const d = dot ? by(dot) : null;

  return (
    <>
      <div className="row between"><button className="ghost small" onClick={onBack}>← All challenges</button><span className="chip">{cables.length} of {ch.maxCables} cables</span></div>
      <h2 style={{ marginBottom: 0 }}>{ch.name}</h2>
      <p style={{ margin: '4px 0' }}>{ch.hint}</p>
      <section className="card reallife"><p style={{ margin: 0 }}>🌍 {ch.why}</p></section>
      <svg viewBox="0 0 360 300" data-testid="net-board" role="img" aria-label="Network of devices" style={{ width: '100%', maxWidth: 480, background: 'var(--surface)', borderRadius: 12 }}>
        {cables.map((c, i) => <line key={i} data-testid="net-cable" x1={by(c[0]).x} y1={by(c[0]).y} x2={by(c[1]).x} y2={by(c[1]).y} stroke="currentColor" strokeWidth="3" />)}
        {ch.devices.map((v) => (
          <g key={v.id} onClick={() => tap(v.id)} style={{ cursor: 'pointer' }} data-testid={`net-dev-${v.id}`} role="button" tabIndex={0} aria-label={`${v.name}${sel === v.id ? ' (selected)' : ''}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') tap(v.id); }}>
            <circle cx={v.x} cy={v.y} r={26} fill="var(--bg, #fff)" stroke={sel === v.id ? 'var(--brand)' : 'currentColor'} strokeWidth={sel === v.id ? 4 : 2} />
            <text x={v.x} y={v.y + 8} textAnchor="middle" fontSize="24">{v.emoji}</text>
            <text x={v.x} y={v.y + 44} textAnchor="middle" fontSize="11" fill="currentColor">{v.name}</text>
          </g>
        ))}
        {d && <text x={d.x} y={d.y - 30} textAnchor="middle" fontSize="22" data-testid="net-packet">✉️</text>}
      </svg>
      <div className="row" style={{ marginTop: 10 }}>
        <button onClick={send} data-testid="net-send">✉️ Send a packet</button>
        <button className="ghost" onClick={() => { setCables([]); setSel(null); setMsg(null); }}>Remove all cables</button>
      </div>
      {sel && <p role="status"><small>Now tap the device to connect {by(sel).name} to. (Tap an existing cable's two devices to remove it.)</small></p>}
      {msg && <p role="status" data-testid="net-msg" className={`msg ${msg.ok ? 'ok' : 'error'}`}>{msg.ok ? '🎉 ' : ''}{msg.text}</p>}
    </>
  );
}
