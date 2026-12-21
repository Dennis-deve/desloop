'use client';
import { useState } from 'react';
import type { Band } from '../lib/age';
import { CIPHER_PUZZLES, CODE_REVIEWS, CYBER_RULES, PHISH, PLEDGE, analyseUrl, caesar, checkPassword, crack, makeLog, worstOffender } from '../lib/cyber';

const PLEDGE_KEY = 'desloop.cyber.pledge';
type Mod = 'password' | 'phishing' | 'cipher' | 'logs' | 'code';
const NAMES: Record<Mod, string> = { password: '🔑 Password lab', phishing: '🎣 Spot the trick', cipher: '🔐 Secret codes', logs: '🕵️ Log detective', code: '🧑‍💻 Code review' };

/** Defensive security practice. Everything is simulated on this device: nothing here reaches the network or any real system. */
export function CyberRange({ band, onExit }: { band: Band; onExit: () => void }) {
  const rules = CYBER_RULES[band];
  const [signed, setSigned] = useState(() => { try { return localStorage.getItem(PLEDGE_KEY) === '1'; } catch { return false; } });
  const [mod, setMod] = useState<Mod | null>(null);
  if (rules.pledge && !signed) {
    return (
      <>
        <button className="ghost small" onClick={onExit}>← Back to lessons</button>
        <h2>🛡️ Cyber range</h2>
        <section className="card" data-testid="cyber-pledge">
          <h3 style={{ marginTop: 0 }}>The ethics promise</h3>
          <p>{PLEDGE}</p>
          <button onClick={() => { try { localStorage.setItem(PLEDGE_KEY, '1'); } catch { /* ignore */ } setSigned(true); }} data-testid="cyber-agree">I promise</button>
        </section>
      </>
    );
  }
  return (
    <>
      <button className="ghost small" onClick={mod ? () => setMod(null) : onExit}>← {mod ? 'All cyber labs' : 'Back to lessons'}</button>
      <h2>🛡️ {rules.title}</h2>
      {!mod && <>
        <p>{rules.summary}</p>
        <section className="card reallife"><h3>🌍 Why this matters</h3><p style={{ margin: 0 }}>Banks, hospitals, schools and mobile money all depend on people who know how attacks work, so they can stop them. Everything here is practice on pretend systems: nothing touches the internet or anyone's real accounts.</p></section>
        <ul className="grid two">{rules.modules.map((m) => <li key={m} className="card" style={{ marginTop: 0 }}><h3 style={{ margin: 0 }}>{NAMES[m]}</h3><button style={{ marginTop: 10 }} onClick={() => setMod(m)} data-testid={`cyber-${m}`}>Open</button></li>)}</ul>
      </>}
      {mod === 'password' && <Password />}
      {mod === 'phishing' && <Phishing />}
      {mod === 'cipher' && <Cipher />}
      {mod === 'logs' && <Logs />}
      {mod === 'code' && <CodeReview />}
    </>
  );
}

function Password() {
  const [pw, setPw] = useState('');
  const r = checkPassword(pw);
  const colours = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4'];
  return (
    <section className="card">
      <p>Type a made-up password to test it. <b>Never type your real passwords into any website you do not trust.</b> This test runs only on your device.</p>
      <input data-testid="pw-input" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Try: password, then a long one" autoComplete="off" spellCheck={false} />
      {pw && <>
        <div className="bar" style={{ marginTop: 10 }}><span style={{ width: `${(r.score + 1) * 20}%`, background: colours[r.score] }} /></div>
        <p data-testid="pw-result"><b>{r.label}.</b> A fast attacker could guess it in {r.crackTime}.</p>
        <ul style={{ paddingLeft: 18 }}>{r.tips.map((t) => <li key={t}>{t}</li>)}</ul>
      </>}
      <p className="panel-soft">💡 Four random words, like <i>maize lantern river cloud</i>, are easy to remember and hard to guess. Use a different password for every account, and turn on a second step (like a code) where you can.</p>
    </section>
  );
}

function Phishing() {
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<boolean | null>(null);
  const [score, setScore] = useState(0);
  const p = PHISH[i];
  const done = i >= PHISH.length;
  if (done) return <section className="card" data-testid="phish-done"><h3 style={{ marginTop: 0 }}>You got {score} of {PHISH.length}</h3><p>The tricks to remember: a hurry or a threat, a request for a password or money, a link you did not expect, and an address that is almost right.</p><button onClick={() => { setI(0); setScore(0); setPick(null); }}>Play again</button></section>;
  const check = p.url ? analyseUrl(p.url) : null;
  return (
    <section className="card">
      <p><small>Message {i + 1} of {PHISH.length} · made up for practice</small></p>
      <div className="panel-soft"><b>{p.channel}</b> from <b>{p.from}</b><p style={{ margin: '6px 0 0' }} data-testid="phish-text">{p.text}{p.url && <code> {p.url}</code>}</p></div>
      {pick === null ? (
        <div className="row" style={{ marginTop: 10 }}>
          <button onClick={() => { setPick(true); if (p.phishing) setScore((s) => s + 1); }} data-testid="phish-yes">🚩 It is a trick</button>
          <button className="ghost" onClick={() => { setPick(false); if (!p.phishing) setScore((s) => s + 1); }} data-testid="phish-no">✅ It looks safe</button>
        </div>
      ) : (
        <>
          <p className={`msg ${pick === p.phishing ? 'ok' : 'error'}`} data-testid="phish-feedback">{pick === p.phishing ? 'Correct!' : 'Not this time.'} This one is {p.phishing ? 'a trick' : 'genuine'}.</p>
          <ul style={{ paddingLeft: 18 }}>{p.clues.map((c) => <li key={c}>{c}</li>)}</ul>
          {check && check.flags.length > 0 && <p><small>Address check: {check.flags.map((f) => f.text).join(' ')}</small></p>}
          <button onClick={() => { setI(i + 1); setPick(null); }} data-testid="phish-next">Next →</button>
        </>
      )}
    </section>
  );
}

function Cipher() {
  const [n, setN] = useState(0);
  const pz = CIPHER_PUZZLES[n % CIPHER_PUZZLES.length];
  const cipher = caesar(pz.plain, pz.shift);
  const [shift, setShift] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const attempt = caesar(cipher, -shift);
  const solved = attempt === pz.plain;
  return (
    <section className="card">
      <p>A <b>Caesar cipher</b> moves every letter along the alphabet. Slide the shift until the message makes sense.</p>
      <p style={{ fontSize: '1.3rem', fontWeight: 800 }} data-testid="cipher-text">{cipher}</p>
      <label>Shift back by: <b>{shift}</b><input type="range" min={0} max={25} value={shift} onChange={(e) => setShift(Number(e.target.value))} data-testid="cipher-shift" /></label>
      <p data-testid="cipher-attempt">{attempt}</p>
      {solved && <p className="msg ok" data-testid="cipher-solved">🎉 You cracked it!</p>}
      <div className="row"><button className="ghost" onClick={() => setShowAll(!showAll)}>{showAll ? 'Hide' : 'Try every shift at once'}</button><button onClick={() => { setN(n + 1); setShift(0); setShowAll(false); }}>New message</button></div>
      {showAll && <><ol style={{ paddingLeft: 18 }}>{crack(cipher).slice(0, 5).map((c) => <li key={c.shift}>Shift {c.shift}: {c.text}</li>)}</ol><p className="panel-soft">💡 There are only 25 shifts, so a computer tries them all in a blink. That is why real encryption uses keys with an astronomically large number of possibilities.</p></>}
    </section>
  );
}

function Logs() {
  const [{ lines, attacker }] = useState(() => makeLog(7));
  const [ip, setIp] = useState('');
  const [result, setResult] = useState<boolean | null>(null);
  const w = worstOffender(lines);
  return (
    <section className="card">
      <p>This made-up server log shows who logged in. One address keeps trying and failing to guess the <b>admin</b> password. Find it.</p>
      <pre data-testid="log" style={{ maxHeight: 260, overflow: 'auto', fontSize: '0.85rem' }}>{lines.join('\n')}</pre>
      <div className="row"><input aria-label="Suspicious address" data-testid="log-ip" value={ip} onChange={(e) => { setIp(e.target.value); setResult(null); }} placeholder="Type the address, like 10.0.0.1" /><button onClick={() => setResult(ip.trim() === attacker)} data-testid="log-check">Check</button></div>
      {result === true && <p className="msg ok" data-testid="log-ok">🎉 Yes! {w.failures} failed logins in a row from one address. The fix: block it, lock the account after a few failures and turn on a second login step.</p>}
      {result === false && <p className="msg error">Not that one. Look for the address with the most "FAILED" lines.</p>}
    </section>
  );
}

function CodeReview() {
  const [i, setI] = useState(0); const [pick, setPick] = useState<number | null>(null);
  const c = CODE_REVIEWS[i % CODE_REVIEWS.length];
  return (
    <section className="card">
      <p><small>Review {(i % CODE_REVIEWS.length) + 1} of {CODE_REVIEWS.length} · {c.title}</small></p>
      <pre>{c.code}</pre>
      <h3>{c.problem}</h3>
      <div style={{ display: 'grid', gap: 8 }}>{c.options.map(([t, ok], k) => <button key={k} className={pick === k ? '' : 'ghost'} disabled={pick !== null} onClick={() => setPick(k)} data-testid={`code-opt-${ok ? 'right' : 'wrong'}`}>{t}</button>)}</div>
      {pick !== null && <><p className={`msg ${c.options[pick][1] ? 'ok' : 'error'}`}>{c.options[pick][1] ? 'Correct.' : 'Not quite.'} {c.fix}</p><button onClick={() => { setI(i + 1); setPick(null); }}>Next review</button></>}
    </section>
  );
}
