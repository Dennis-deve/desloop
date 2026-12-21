'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import type { Band } from '../lib/age';

const err = (e: unknown) => (e as ApiError).message ?? 'Something went wrong.';
const Back = ({ onExit }: { onExit: () => void }) => <button className="ghost small" onClick={onExit}>← Back to lessons</button>;
const Msg = ({ error, ok }: { error?: string; ok?: string }) => (error ? <p role="alert" className="msg error">{error}</p> : ok ? <p role="status" className="msg ok">{ok}</p> : null);

// ---------------------------------------------------------------- Social
interface Community { key: string; name: string; emoji: string; blurb: string }
interface Post { id: string; body: string; status: string; mine: boolean; author: string; avatar: string; createdAt: string }

export function Social({ band, onExit }: { band: Band; onExit: () => void }) {
  const [list, setList] = useState<{ communities: Community[]; phrases: string[] | null } | null>(null);
  const [open, setOpen] = useState<Community | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => { api('GET', '/social/communities').then(setList).catch((e) => setError(err(e))); }, []);
  const load = useCallback(async (c: Community) => { try { setPosts((await api('GET', `/social/communities/${c.key}/posts`)).posts); } catch (e) { setError(err(e)); } }, []);
  useEffect(() => { if (open) void load(open); }, [open, load]);

  async function send(body: { phraseId?: number; text?: string }) {
    if (!open) return;
    setError(''); setOk('');
    try {
      const r = await api('POST', `/social/communities/${open.key}/posts`, body);
      setText('');
      setOk(r.status === 'pending' ? 'Thanks! A person checks every post before others see it.' : 'Posted!');
      await load(open);
    } catch (e) { setError(err(e)); }
  }
  async function report(id: string) {
    const reason = window.prompt('What is wrong with this post? (a few words)');
    if (!reason || reason.trim().length < 2) return;
    try { await api('POST', `/social/posts/${id}/report`, { reason: reason.trim() }); setOk('Thank you. We will look at it.'); await load(open!); } catch (e) { setError(err(e)); }
  }

  return (
    <div data-testid="social">
      <Back onExit={open ? () => setOpen(null) : onExit} />
      <h2>👋 desloop Social</h2>
      <section className="card reallife"><h3>🛟 Staying safe here</h3>
        <p style={{ margin: 0 }}>You only meet people your own age group. There are no private messages. Never share your full name, phone, email or where you live. Tap Report on anything that feels wrong. A grown-up can always help.</p></section>
      <Msg error={error} ok={ok} />
      {!open && list?.communities.map((c) => (
        <button key={c.key} className="card" style={{ textAlign: 'left', width: '100%' }} onClick={() => { setOpen(c); setOk(''); setError(''); }} data-testid={`community-${c.key}`}>
          <b>{c.emoji} {c.name}</b><br /><small>{c.blurb}</small>
        </button>
      ))}
      {open && (
        <>
          <h3>{open.emoji} {open.name}</h3>
          {band === '7-12' ? (
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }} data-testid="phrases">
              {list?.phrases?.map((p, i) => <button key={i} className="ghost" onClick={() => send({ phraseId: i })} data-testid={`phrase-${i}`}>{p}</button>)}
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void send({ text }); }}>
              <label>Say something <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} data-testid="social-text" /></label>
              <button disabled={!text.trim()} data-testid="social-send">Post</button>
              {band === '13-17' && <small> Posts are checked by a person before others see them.</small>}
            </form>
          )}
          <ul data-testid="posts" style={{ listStyle: 'none', padding: 0 }}>
            {posts.map((p) => (
              <li key={p.id} className="card" data-testid="post">
                <b>{p.avatar} {p.author}</b>{p.status === 'pending' && <em> (waiting to be checked)</em>}
                <p style={{ margin: '4px 0' }}>{p.body}</p>
                {!p.mine && <button className="ghost small" onClick={() => report(p.id)}>🚩 Report</button>}
              </li>
            ))}
            {posts.length === 0 && <li>Nothing here yet. Be the first!</li>}
          </ul>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Marketplace
interface Listing { id: string; title: string; description: string; licence: string; licenceText: string; priceMinor: number; currency: string; seller: string; owned: boolean; feeMinor: number }
const money = (n: number, c = 'GHS') => (n === 0 ? 'Free' : `${c} ${(n / 100).toFixed(2)}`);

export function Marketplace({ onExit }: { onExit: () => void }) {
  const [info, setInfo] = useState<any>(null);
  const [seller, setSeller] = useState<{ status: string; payoutsReady?: boolean; payoutLabel?: string } | null>(null);
  const [shop, setShop] = useState<Listing[]>([]);
  const [mine, setMine] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [legal, setLegal] = useState('');
  const [sure, setSure] = useState(false);
  const [banks, setBanks] = useState<{ name: string; code: string }[]>([]);
  const [bank, setBank] = useState({ code: '', number: '' });
  const [f, setF] = useState({ title: '', description: '', licence: 'personal-use', price: '0', fileName: 'index.html', content: '' });

  const load = useCallback(async () => {
    try {
      const [i, s, l, m] = await Promise.all([api('GET', '/market/info'), api('GET', '/market/seller'), api('GET', '/market/listings'), api('GET', '/market/my-listings')]);
      setInfo(i); setSeller(s); setShop(l.listings); setMine(m.listings); setError('');
      if (s.status === 'verified' && !s.payoutsReady) api('GET', '/market/banks').then((b) => setBanks(b.banks)).catch(() => {});
    } catch (e) { setError(err(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function get(l: Listing) {
    setError(''); setOk('');
    try {
      const r = await api('POST', `/market/listings/${l.id}/buy`);
      if (r.authorizationUrl) { window.location.href = r.authorizationUrl; return; }
      setOk('It is yours. Download it below.'); await load();
    } catch (e) { setError(err(e)); }
  }
  async function download(l: Listing) {
    try {
      const r = await api('GET', `/market/listings/${l.id}/download`);
      const blob = new Blob([JSON.stringify({ title: r.title, licence: r.licenceText, files: r.files }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${l.title.replace(/[^A-Za-z0-9 ._-]/g, '')}.json`; a.click();
    } catch (e) { setError(err(e)); }
  }
  async function apply() {
    try { await api('POST', '/market/seller', { legalName: legal, confirm18: sure }); setOk('Thanks. We will verify you before you can list anything.'); await load(); } catch (e) { setError(err(e)); }
  }
  async function create() {
    setError(''); setOk('');
    try {
      await api('POST', '/market/listings', { title: f.title, description: f.description, licence: f.licence, priceMinor: Math.round(Number(f.price) * 100), files: { [f.fileName]: f.content } });
      setOk('Submitted. A person reviews every listing before it appears.'); setF({ ...f, title: '', description: '', content: '' }); await load();
    } catch (e) {
      const b = (e as any); setError(b.message === 'Automatic checks found problems' ? 'The automatic checks found a problem with your files. Remove anything that loads other websites, runs system commands or includes an email address.' : err(e));
    }
  }

  return (
    <div data-testid="market">
      <Back onExit={onExit} />
      <h2>🛒 desloop Marketplace</h2>
      <section className="card reallife"><h3>How it works</h3>
        <p style={{ margin: 0 }}>Verified adult sellers share templates and projects. Every listing is reviewed by a person. desloop keeps {info?.feePercent ?? 10}% of each sale (shown before you pay). Each item shows what you may do with it.</p></section>
      <Msg error={error} ok={ok} />
      <h3>Shop</h3>
      <ul style={{ listStyle: 'none', padding: 0 }} data-testid="shop">
        {shop.map((l) => (
          <li key={l.id} className="card" data-testid="listing">
            <b>{l.title}</b> · {money(l.priceMinor, l.currency)} <small>by {l.seller}</small>
            <p style={{ margin: '4px 0' }}>{l.description}</p>
            <small>📜 {l.licenceText}{l.priceMinor > 0 && ` · Includes a ${money(l.feeMinor, l.currency)} desloop fee`}</small><br />
            {l.owned ? <button onClick={() => download(l)} data-testid="download">Download</button> : <button onClick={() => get(l)} data-testid="get">{l.priceMinor === 0 ? 'Get it free' : 'Buy'}</button>}
          </li>
        ))}
        {shop.length === 0 && <li>Nothing for sale yet.</li>}
      </ul>

      <h3>Sell</h3>
      {seller?.status === 'none' && (
        <section className="card">
          <p>To sell, you must be 18 or older and verified by desloop.</p>
          <label>Your full legal name <input value={legal} onChange={(e) => setLegal(e.target.value)} data-testid="legal-name" /></label>
          <label><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} data-testid="seller-18" /> I am 18 or older</label>
          <button disabled={legal.trim().length < 2 || !sure} onClick={apply} data-testid="seller-apply">Apply to sell</button>
        </section>
      )}
      {seller?.status === 'pending' && <p className="msg info" data-testid="seller-pending">Your application is waiting for verification.</p>}
      {seller?.status === 'rejected' && <p className="msg error">Your seller application was not approved.</p>}
      {seller?.status === 'verified' && !seller.payoutsReady && (
        <section className="card" data-testid="payout-setup">
          <h4>Set up payouts for paid items</h4>
          <p style={{ marginTop: 0 }}>Buyers pay through Paystack and your share goes straight to your account. We pass your bank details to Paystack and do not keep your account number. Paystack's own processing fee comes out of your share.</p>
          <label>Bank <select value={bank.code} onChange={(e) => setBank({ ...bank, code: e.target.value })} data-testid="bank-select"><option value="">Choose…</option>{banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}</select></label>
          <label>Account number <input inputMode="numeric" value={bank.number} onChange={(e) => setBank({ ...bank, number: e.target.value.replace(/\D/g, '') })} data-testid="bank-number" /></label>
          <button disabled={!bank.code || bank.number.length < 6} onClick={async () => { try { await api('POST', '/market/seller/payout', { bankCode: bank.code, accountNumber: bank.number }); setBank({ code: '', number: '' }); setOk('Payouts are set up.'); await load(); } catch (e) { setError(err(e)); } }} data-testid="bank-save">Save payout account</button>
          <p><small>You can still list free items without this.</small></p>
        </section>
      )}
      {seller?.status === 'verified' && seller.payoutsReady && <p className="msg ok" data-testid="payout-ready">Payouts go to: {seller.payoutLabel}</p>}
      {seller?.status === 'verified' && (
        <section className="card">
          <label>Title <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="l-title" /></label>
          <label>Description <textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={2} data-testid="l-desc" /></label>
          <label>Licence <select value={f.licence} onChange={(e) => setF({ ...f, licence: e.target.value })}>{Object.keys(info?.licences ?? {}).map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
          <small>{info?.licences?.[f.licence]}</small>
          <label>Price in GHS (0 = free) <input type="number" min={0} step="0.5" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} data-testid="l-price" /></label>
          <label>File name <input value={f.fileName} onChange={(e) => setF({ ...f, fileName: e.target.value })} /></label>
          <label>File contents <textarea value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} rows={5} data-testid="l-content" /></label>
          <button onClick={create} disabled={!f.title || !f.description || !f.content} data-testid="l-submit">Submit for review</button>
        </section>
      )}
      {mine.length > 0 && <ul data-testid="my-listings">{mine.map((m) => <li key={m.id}>{m.title}: <b>{m.status}</b>{m.sales > 0 && ` · ${m.sales} sold`}{m.reviewNote && ` · ${m.reviewNote}`}</li>)}</ul>}
    </div>
  );
}

// ---------------------------------------------------------------- Ventures
export function Ventures({ onExit }: { onExit: () => void }) {
  const [me, setMe] = useState<any>(null);
  const [mentors, setMentors] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [name, setName] = useState('');
  const [pitch, setPitch] = useState('');
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [m, setM] = useState({ expertise: '', conflicts: '', sure: false });
  const [ask, setAsk] = useState<{ id: string; message: string; share: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([api('GET', '/ventures/me'), api('GET', '/ventures/mentors')]);
      setMe(a); setMentors(b.mentors); setError('');
      setName((n) => n || a.venture?.name || ''); setPitch((p) => p || a.venture?.pitch || ''); setChecks((c) => (Object.keys(c).length ? c : a.venture?.checklist ?? {}));
    } catch (e) { setError(err(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = (fn: () => Promise<unknown>, msg: string) => async () => { setError(''); try { await fn(); setOk(msg); await load(); } catch (e) { setError(err(e)); } };
  const done = Object.values(checks).filter(Boolean).length;

  return (
    <div data-testid="ventures">
      <Back onExit={onExit} />
      <h2>🌱 desloop Ventures</h2>
      <section className="card reallife"><h3>What this is</h3>
        <p style={{ margin: 0 }}>Get ready for a real launch: a checklist, a clear pitch and introductions to vetted mentors. desloop does not sell shares or arrange investment. Nothing about you is shared with anyone unless you choose.</p></section>
      <Msg error={error} ok={ok} />
      <section className="card">
        <h3>Your venture</h3>
        <label>Name <input value={name} onChange={(e) => setName(e.target.value)} data-testid="v-name" /></label>
        <label>Pitch in a few sentences <textarea rows={3} value={pitch} onChange={(e) => setPitch(e.target.value)} data-testid="v-pitch" /></label>
        <h4>Readiness: {done} of {me?.readiness.length ?? 8}</h4>
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {me?.readiness.map((r: any) => <li key={r.key}><label><input type="checkbox" checked={!!checks[r.key]} onChange={(e) => setChecks({ ...checks, [r.key]: e.target.checked })} data-testid={`ready-${r.key}`} /> {r.text}</label></li>)}
        </ul>
        <button disabled={name.trim().length < 2 || pitch.trim().length < 10} onClick={run(() => api('PUT', '/ventures/me', { name, pitch, checklist: checks }), 'Saved.')} data-testid="v-save">Save</button>
      </section>

      <section className="card">
        <h3>Mentors</h3>
        {mentors.length === 0 && <p>No mentors are listed yet.</p>}
        <ul style={{ listStyle: 'none', padding: 0 }} data-testid="mentors">
          {mentors.map((x) => (
            <li key={x.id} className="card"><b>{x.avatar} {x.name}</b><br />{x.expertise}<br /><small>Conflicts of interest: {x.conflicts}</small><br />
              {ask && ask.id === x.id ? (
                <>
                  <textarea rows={2} value={ask.message} onChange={(e) => { const v = e.target.value; setAsk((c) => c && { ...c, message: v }); }} placeholder="What would you like help with?" data-testid="intro-msg" />
                  <label><input type="checkbox" checked={ask.share} onChange={(e) => { const v = e.target.checked; setAsk((c) => c && { ...c, share: v }); }} /> If they accept, share my email with them</label>
                  <button disabled={ask.message.trim().length < 5} onClick={run(() => api('POST', '/ventures/intros', { mentorId: x.id, message: ask!.message, shareEmail: ask!.share }).then(() => setAsk(null)), 'Request sent.')} data-testid="intro-send">Send request</button>
                </>
              ) : <button className="ghost small" onClick={() => setAsk({ id: x.id, message: '', share: false })} data-testid="intro-ask">Ask for an introduction</button>}
            </li>
          ))}
        </ul>
        {me?.introsSent.length > 0 && <><h4>Your requests</h4><ul data-testid="intros-sent">{me.introsSent.map((i: any) => <li key={i.id}>{i.mentor}: <b>{i.status}</b></li>)}</ul></>}
      </section>

      <section className="card">
        <h3>Become a mentor</h3>
        {me?.mentor ? <p data-testid="mentor-status">Your mentor application: <b>{me.mentor.status}</b></p> : (
          <>
            <label>What can you help with? <input value={m.expertise} onChange={(e) => setM({ ...m, expertise: e.target.value })} data-testid="m-exp" /></label>
            <label>Any conflicts of interest (write "None" if none) <input value={m.conflicts} onChange={(e) => setM({ ...m, conflicts: e.target.value })} data-testid="m-conf" /></label>
            <label><input type="checkbox" checked={m.sure} onChange={(e) => setM({ ...m, sure: e.target.checked })} /> I am 18 or older</label>
            <button disabled={m.expertise.trim().length < 5 || m.conflicts.trim().length < 2 || !m.sure} onClick={run(() => api('POST', '/ventures/mentor', { expertise: m.expertise, conflicts: m.conflicts, confirm18: true }), 'Application sent for vetting.')} data-testid="m-apply">Apply</button>
          </>
        )}
        {me?.introsReceived.length > 0 && (
          <>
            <h4>Requests to you</h4>
            <ul data-testid="intros-received">
              {me.introsReceived.map((i: any) => (
                <li key={i.id}>{i.founder} ({i.venture ?? 'venture'}): “{i.message}” <b>{i.status}</b>{i.founderEmail && ` · ${i.founderEmail}`}
                  {i.status === 'requested' && <> <button className="ghost small" onClick={run(() => api('POST', `/ventures/intros/${i.id}`, { accept: true }), 'Accepted.')} data-testid="intro-accept">Accept</button> <button className="ghost small" onClick={run(() => api('POST', `/ventures/intros/${i.id}`, { accept: false }), 'Declined.')}>Decline</button></>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
