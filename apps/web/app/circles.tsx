'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Msg, errText } from './ui-bits';

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => { try { setData(await api<T>('GET', path)); setError(''); } catch (e) { setError(errText(e)); } }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, setError, load };
}
function useRun(load: () => Promise<void>) {
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const run = (fn: () => Promise<unknown>, msg: string) => async () => { setError(''); setOk(''); try { await fn(); setOk(msg); await load(); } catch (e) { setError(errText(e)); } };
  return { error, ok, run, setError };
}

// ------------------------------------------------------------------ Clubs
export function Clubs() {
  const clubs = useLoad<{ band: string; clubs: any[] }>('/clubs');
  const mine = useLoad<{ clubs: any[] }>('/clubs/mine');
  const leader = useLoad<{ status: string }>('/clubs/leader');
  const [openId, setOpenId] = useState<string | null>(null);
  const reload = async () => { await Promise.all([clubs.load(), mine.load(), leader.load()]); };
  const { error, ok, run } = useRun(reload);
  const [stmt, setStmt] = useState('');
  const [sure, setSure] = useState(false);
  const [f, setF] = useState({ name: '', blurb: '', band: '13-17', coLeaderEmail: '' });
  if (openId) return <ClubSpace id={openId} lead={!!mine.data?.clubs.find((c) => c.id === openId && c.accepted)} onBack={() => setOpenId(null)} />;
  const isAdult = !clubs.error; // browse works for everyone allowed in Social
  return (
    <div data-testid="clubs">
      <section className="card reallife"><h3>How clubs keep everyone safe</h3>
        <p style={{ margin: 0 }}>Every club is led by at least two adults that desloop has checked, so no adult is ever alone with children. Clubs are for one age group. Children need a parent to switch on desloop Social, and a leader approves each one. There are no private messages. Adults run and look after a children's club but never post in it.</p></section>
      <Msg error={error || clubs.error} ok={ok} />
      {isAdult && (
        <section className="card"><h3>Clubs for you</h3>
          {clubs.data?.clubs.length === 0 && <p>No clubs for your age group have opened yet.</p>}
          {clubs.data?.clubs.map((c) => (
            <div key={c.id} className="card" data-testid="club">
              <b>{c.name}</b> · {c.members} member(s)<p style={{ margin: '6px 0' }}>{c.blurb}</p>
              {c.myStatus === 'member' || c.iLead ? <button className="small" onClick={() => setOpenId(c.id)} data-testid="club-open">Open</button>
                : c.myStatus === 'requested' ? <span>⏳ Waiting for a leader to say yes</span>
                : <button className="small" onClick={run(() => api('POST', `/clubs/${c.id}/join`), 'Asked to join. A leader will answer.')} data-testid="club-join">Ask to join</button>}
              {c.myStatus === 'member' && <button className="ghost small" onClick={run(() => api('POST', `/clubs/${c.id}/leave`), 'You left the club.')}>Leave</button>}
            </div>
          ))}
        </section>
      )}
      {mine.data && mine.data.clubs.length > 0 && (
        <section className="card"><h3>Clubs you lead</h3>
          {mine.data.clubs.map((c) => (
            <div key={c.id} className="card">
              <b>{c.name}</b> · {c.status} · {c.leaders} leader(s) accepted · {c.members} member(s)
              {!c.accepted && <button className="small" onClick={run(() => api('POST', `/clubs/${c.id}/accept-lead`), 'You are now a leader of this club.')}>Accept being a leader</button>}
              {c.accepted && c.status === 'active' && <Roster clubId={c.id} />}
              {c.status === 'pending' && <p><small>Waiting for the desloop team to open it (needs two leaders who have accepted).</small></p>}
            </div>
          ))}
        </section>
      )}
      {leader.data && (
        <section className="card"><h3>Lead a club</h3>
          {leader.data.status === 'none' || leader.data.status === 'rejected' ? (
            <>
              <p>Club leaders are adults who are vetted by the desloop team first.</p>
              <label>Why you, and what experience you have with young people <textarea rows={3} value={stmt} onChange={(e) => setStmt(e.target.value)} data-testid="leader-statement" /></label>
              <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} style={{ width: 24, minHeight: 24 }} data-testid="leader-sure" /> I am 18 or older</label>
              <button disabled={!sure || stmt.trim().length < 10} onClick={run(() => api('POST', '/clubs/leader', { statement: stmt.trim(), confirm18: true }), 'Applied. The desloop team will check and answer.')} data-testid="leader-apply">Apply</button>
            </>
          ) : leader.data.status === 'pending' ? <p>⏳ Your application is being checked.</p> : (
            <>
              <p>✅ You are a vetted leader. A club needs a second vetted leader, so ask a co-leader to apply first.</p>
              <div style={{ display: 'grid', gap: 8 }}>
                <label>Club name <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="club-name" /></label>
                <label>What it is about <textarea rows={2} value={f.blurb} onChange={(e) => setF({ ...f, blurb: e.target.value })} data-testid="club-blurb" /></label>
                <label>Age group <select value={f.band} onChange={(e) => setF({ ...f, band: e.target.value })}><option value="7-12">7 to 12</option><option value="13-17">13 to 17</option><option value="adult">Adults</option></select></label>
                <label>Second leader's email <input type="email" value={f.coLeaderEmail} onChange={(e) => setF({ ...f, coLeaderEmail: e.target.value })} data-testid="club-co" /></label>
                <button disabled={f.name.trim().length < 3 || f.blurb.trim().length < 10 || !f.coLeaderEmail.includes('@')} onClick={run(() => api('POST', '/clubs', { ...f, name: f.name.trim(), blurb: f.blurb.trim(), coLeaderEmail: f.coLeaderEmail.trim() }), 'Club created. It opens once both leaders have accepted and the desloop team approves.')} data-testid="club-create">Create club</button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function Roster({ clubId }: { clubId: string }) {
  const r = useLoad<{ members: any[] }>(`/clubs/${clubId}/roster`);
  const { error, run } = useRun(r.load);
  return (
    <div><Msg error={error} />
      {r.data?.members.map((m) => (
        <p key={m.id} data-testid="roster-row">{m.avatar} {m.name} · {m.status}{' '}
          {m.status === 'requested' && <button className="small" onClick={run(() => api('POST', `/clubs/${clubId}/members/${m.id}`, { to: 'member' }), 'Approved.')} data-testid="approve-member">Approve</button>}
          {m.status === 'requested' && <button className="ghost small" onClick={run(() => api('POST', `/clubs/${clubId}/members/${m.id}`, { to: 'declined' }), 'Declined.')}>Decline</button>}
          {m.status === 'member' && <button className="ghost small" onClick={run(() => api('POST', `/clubs/${clubId}/members/${m.id}`, { to: 'removed' }), 'Removed.')}>Remove</button>}
        </p>
      ))}
      {r.data?.members.length === 0 && <p><small>No members yet.</small></p>}
    </div>
  );
}

function ClubSpace({ id, lead, onBack }: { id: string; lead: boolean; onBack: () => void }) {
  const space = useLoad<{ band: string; lead: boolean }>(`/clubs/${id}/space`);
  const posts = useLoad<{ posts: any[] }>(`/clubs/${id}/posts`);
  const [phrases, setPhrases] = useState<string[]>([]);
  const [text, setText] = useState('');
  const { error, ok, run, setError } = useRun(posts.load);
  useEffect(() => { if (space.data?.band === '7-12') api('GET', '/social/communities').then((r) => setPhrases(r.phrases ?? [])).catch(() => undefined); }, [space.data?.band]);
  const canPost = space.data && !(space.data.lead && space.data.band !== 'adult');
  return (
    <div data-testid="club-space">
      <button className="ghost small" onClick={onBack}>← Clubs</button>
      <Msg error={error || posts.error} ok={ok} />
      {!canPost && space.data && <p className="msg ok">You lead this club. Members post here; you keep it safe and approve who joins.</p>}
      {canPost && space.data?.band === '7-12' && <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{phrases.map((p, i) => <button key={i} className="ghost small" onClick={run(() => api('POST', `/clubs/${id}/posts`, { phraseId: i }), 'Posted!')}>{p}</button>)}</div>}
      {canPost && space.data?.band !== '7-12' && (
        <section className="card"><textarea rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Say something kind or useful. No contact details." data-testid="club-text" />
          <button disabled={!text.trim()} onClick={async () => { setError(''); try { const r = await api('POST', `/clubs/${id}/posts`, { text: text.trim() }); setText(''); await posts.load(); if (r.status === 'pending') setError(''); } catch (e) { setError(errText(e)); } }} data-testid="club-post">Post</button></section>
      )}
      {posts.data?.posts.map((p) => <section className="card" key={p.id}>{p.avatar} <b>{p.author}</b>{p.status === 'pending' ? ' · ⏳ waiting for a moderator' : ''}<p style={{ margin: '6px 0' }}>{p.body}</p>
        {!p.mine && <button className="ghost small" onClick={run(() => api('POST', `/social/posts/${p.id}/report`, { reason: 'Reported from a club' }), 'Thank you. A person will look at it.')}>Report</button>}</section>)}
      {lead && <Roster clubId={id} />}
    </div>
  );
}

// ------------------------------------------------------------------ Talent
export function Talent() {
  const me = useLoad<any>('/talent/me');
  const { error, ok, run } = useRun(me.load);
  const [p, setP] = useState({ headline: '', skills: '', visible: false });
  const [r, setR] = useState({ company: '', purpose: '', sure: false });
  const [q, setQ] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const [msg, setMsg] = useState<Record<string, string>>({});
  useEffect(() => { if (me.data?.profile) setP(me.data.profile); }, [me.data?.profile]);
  const [role, setRole] = useState(''); const [why, setWhy] = useState(false);
  const match = async () => { try {
    const m = await api<any>('POST', '/assist/talent', { role: role.trim() });
    const all = (await api<any>('GET', '/talent/search?q=')).talent as any[];
    setFound(m.matches.map((x: any) => ({ ...(all.find((a) => a.id === x.talentId) ?? {}), headline: x.headline, skills: `Why: ${x.reason}` })).filter((x: any) => x.id));
    setWhy(true);
  } catch (e) { me.setError(errText(e)); } };
  const search = async () => { try { setFound((await api('GET', `/talent/search?q=${encodeURIComponent(q)}`)).talent); } catch (e) { me.setError(errText(e)); } };
  const recruiter = me.data?.recruiter;
  return (
    <div data-testid="talent">
      <section className="card reallife"><h3>How this works</h3>
        <p style={{ margin: 0 }}>Adults can choose to appear to verified employers with a headline and skills. A recruiter sees only a first name. They can ask to talk, and you decide whether to answer and whether to share your email. Nobody under 18 is ever listed.</p></section>
      <Msg error={error || me.error} ok={ok} />
      <section className="card"><h3>Your profile</h3>
        <label>Headline <input value={p.headline} onChange={(e) => setP({ ...p, headline: e.target.value })} data-testid="t-headline" /></label>
        <label>Skills (comma separated) <input value={p.skills} onChange={(e) => setP({ ...p, skills: e.target.value })} data-testid="t-skills" /></label>
        <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={p.visible} onChange={(e) => setP({ ...p, visible: e.target.checked })} style={{ width: 24, minHeight: 24 }} data-testid="t-visible" /> Show my profile to verified recruiters</label>
        <button disabled={p.headline.trim().length < 5 || p.skills.trim().length < 2} onClick={run(() => api('PUT', '/talent/profile', p), 'Saved.')} data-testid="t-save">Save</button>
      </section>
      {me.data?.requests.length > 0 && <section className="card"><h3>Employers who want to talk</h3>
        {me.data.requests.map((x: any) => <div key={x.id} className="card"><b>{x.company}</b> · {x.status}<p style={{ margin: '6px 0' }}>{x.message}</p>
          {x.status === 'requested' && <div className="row" style={{ gap: 8 }}>
            <button className="small" onClick={run(() => api('POST', `/talent/requests/${x.id}`, { accept: true, shareEmail: true }), 'Accepted. Your email was shared.')}>Accept and share my email</button>
            <button className="ghost small" onClick={run(() => api('POST', `/talent/requests/${x.id}`, { accept: true, shareEmail: false }), 'Accepted without sharing your email.')}>Accept, keep my email private</button>
            <button className="ghost small" onClick={run(() => api('POST', `/talent/requests/${x.id}`, { accept: false }), 'Declined.')}>Decline</button></div>}</div>)}</section>}
      <section className="card"><h3>I am a recruiter</h3>
        {!recruiter && <>
          <label>Company <input value={r.company} onChange={(e) => setR({ ...r, company: e.target.value })} /></label>
          <label>What you are hiring for <textarea rows={2} value={r.purpose} onChange={(e) => setR({ ...r, purpose: e.target.value })} /></label>
          <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={r.sure} onChange={(e) => setR({ ...r, sure: e.target.checked })} style={{ width: 24, minHeight: 24 }} /> I am 18 or older and will only use this to offer real work</label>
          <button disabled={!r.sure || r.company.trim().length < 2 || r.purpose.trim().length < 10} onClick={run(() => api('POST', '/talent/recruiter', { company: r.company.trim(), purpose: r.purpose.trim(), confirm18: true }), 'Applied. The desloop team will verify you.')}>Apply to be verified</button></>}
        {recruiter?.status === 'pending' && <p>⏳ Waiting for verification.</p>}
        {recruiter?.status === 'rejected' && <p>Not approved.</p>}
        {recruiter?.status === 'verified' && <>
          <p>✅ Verified for {recruiter.company}.</p>
          <div className="row" style={{ gap: 8 }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="skill, e.g. python" data-testid="t-q" /><button onClick={search} data-testid="t-search">Search</button></div>
          <div className="row" style={{ gap: 8 }}><input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Describe the role and let AI shortlist" data-testid="t-role" />
            <button className="ghost small" disabled={role.trim().length < 10} onClick={match} data-testid="t-match">🤖 Suggest matches</button></div>
          {why && <p className="note">AI suggestions use only each person's headline and skills. You choose who to contact.</p>}
          {found.map((x) => <div key={x.id} className="card" data-testid="t-found">{x.avatar} <b>{x.name}</b> · {x.headline}<br /><small>{x.skills}</small>
            <div className="row" style={{ gap: 8 }}><input value={msg[x.id] ?? ''} onChange={(e) => setMsg({ ...msg, [x.id]: e.target.value })} placeholder="Say who you are and what the work is" />
              <button className="small" disabled={(msg[x.id] ?? '').trim().length < 5} onClick={run(() => api('POST', '/talent/contact', { talentId: x.id, message: msg[x.id].trim() }), 'Sent. They decide whether to reply.')}>Ask to talk</button></div></div>)}
          {me.data?.sent.length > 0 && <><h4>Your requests</h4>{me.data.sent.map((s: any) => <p key={s.id}>{s.name}: {s.status}{s.email ? ` · ${s.email}` : ''}</p>)}</>}
        </>}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ Investors
export function Investors() {
  const me = useLoad<any>('/investors/me');
  const list = useLoad<{ investors: any[] }>('/investors');
  const { error, ok, run } = useRun(async () => { await me.load(); await list.load(); });
  const [a, setA] = useState({ firm: '', focus: '', evidence: '', conflicts: '', sure: false });
  const [ask, setAsk] = useState<Record<string, string>>({});
  const [share, setShare] = useState(false);
  const d = me.data;
  return (
    <div data-testid="investors">
      <section className="card reallife"><h3>Please read this first</h3>
        <p style={{ margin: 0 }}>{d?.notice ?? 'desloop does not offer, sell or arrange investments, holds no money and takes no fee. These are introductions between adults. Get your own legal and financial advice.'}</p></section>
      <Msg error={error || me.error} ok={ok} />
      {d && <section className="card"><h3>Your readiness</h3><p>{d.ready.done} of {d.ready.total} done. You need {d.ready.needed} to ask for an introduction. Update it in <a href="/ventures">Ventures</a>.</p></section>}
      <section className="card"><h3>Vetted investors</h3>
        {list.data?.investors.length === 0 && <p>No investors have been vetted yet.</p>}
        {list.data?.investors.map((i) => (
          <div key={i.id} className="card" data-testid="investor">{i.avatar} <b>{i.name}</b> · {i.firm}<p style={{ margin: '6px 0' }}>{i.focus}<br /><small>Conflicts of interest: {i.conflicts}</small></p>
            <textarea rows={2} placeholder="Introduce your venture in a few sentences" value={ask[i.id] ?? ''} onChange={(e) => setAsk({ ...ask, [i.id]: e.target.value })} />
            <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} style={{ width: 24, minHeight: 24 }} /> If they accept, share my email with them</label>
            <button className="small" disabled={!d?.ready.ok || (ask[i.id] ?? '').trim().length < 5} onClick={run(() => api('POST', '/investors/intros', { investorId: i.id, message: ask[i.id].trim(), shareEmail: share }), 'Asked. They decide whether to accept.')} data-testid="intro-ask">Ask for an introduction</button></div>
        ))}
      </section>
      {d?.introsSent.length > 0 && <section className="card"><h3>Your requests</h3>{d.introsSent.map((s: any) => <p key={s.id}>{s.firm}: <b>{s.status}</b></p>)}</section>}
      {d?.investor?.status === 'vetted' && d.introsReceived.length > 0 && <section className="card"><h3>Founders asking to meet you</h3>{d.introsReceived.map((s: any) => <div key={s.id} className="card"><b>{s.founder}</b> · {s.venture}<p style={{ margin: '6px 0' }}>{s.message}</p>
        {s.status === 'requested' ? <div className="row" style={{ gap: 8 }}><button className="small" onClick={run(() => api('POST', `/investors/intros/${s.id}`, { accept: true }), 'Accepted.')}>Accept</button><button className="ghost small" onClick={run(() => api('POST', `/investors/intros/${s.id}`, { accept: false }), 'Declined.')}>Decline</button></div> : <p>{s.status}{s.founderEmail ? ` · ${s.founderEmail}` : ''}</p>}</div>)}</section>}
      <section className="card"><h3>I am an investor</h3>
        {d?.investor ? <p>Your application: <b>{d.investor.status}</b> ({d.investor.firm}).</p> : <>
          <label>Firm or network <input value={a.firm} onChange={(e) => setA({ ...a, firm: e.target.value })} /></label>
          <label>What you invest in <input value={a.focus} onChange={(e) => setA({ ...a, focus: e.target.value })} /></label>
          <label>How we can check you are who you say (registration, past investments, references) <textarea rows={2} value={a.evidence} onChange={(e) => setA({ ...a, evidence: e.target.value })} /></label>
          <label>Conflicts of interest <input value={a.conflicts} onChange={(e) => setA({ ...a, conflicts: e.target.value })} /></label>
          <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={a.sure} onChange={(e) => setA({ ...a, sure: e.target.checked })} style={{ width: 24, minHeight: 24 }} /> I am 18 or older</label>
          <button disabled={!a.sure || a.firm.trim().length < 2 || a.focus.trim().length < 5 || a.evidence.trim().length < 10 || a.conflicts.trim().length < 2} onClick={run(() => api('POST', '/investors/apply', { firm: a.firm.trim(), focus: a.focus.trim(), evidence: a.evidence.trim(), conflicts: a.conflicts.trim(), confirm18: true }), 'Applied. The desloop team will vet you.')}>Apply to be vetted</button></>}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ AI agents
export function Agents() {
  const mine = useLoad<{ listings: any[] }>('/market/my-listings');
  const all = useLoad<{ listings: any[] }>('/market/listings');
  const { error, ok, run } = useRun(async () => { await mine.load(); await all.load(); });
  const [f, setF] = useState({ name: '', purpose: '', instructions: '', greeting: '', licence: 'personal-use', price: '0' });
  const [chat, setChat] = useState<{ id: string; name: string; greeting: string } | null>(null);
  const [lines, setLines] = useState<{ who: 'me' | 'agent'; text: string }[]>([]);
  const [msg, setMsg] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const owned = (all.data?.listings ?? []).filter((l) => l.kind === 'agent' && l.owned);
  const myAgents = (mine.data?.listings ?? []).filter((l) => l.kind === 'agent');
  const open = async (l: any) => { try { const i = await api('GET', `/market/agents/${l.id}`); setChat({ id: l.id, name: i.name, greeting: i.greeting }); setLines([{ who: 'agent', text: i.greeting }]); } catch (e) { me2(errText(e)); } };
  const [err2, me2] = useState('');
  return (
    <div data-testid="agents">
      <section className="card reallife"><h3>AI agents for adults</h3>
        <p style={{ margin: 0 }}>An agent is a name, a purpose and written instructions for a learning helper. Every agent is checked automatically and read by a person before it is for sale, and it runs through the same safety check as every AI chat. Agents are for adults only and can never be used by a child. Agents are never allowed to ask for personal details.</p></section>
      <Msg error={error || err2 || mine.error} ok={ok} />
      {chat ? (
        <section className="card" data-testid="agent-chat"><button className="ghost small" onClick={() => setChat(null)}>← Agents</button><h3>🤖 {chat.name}</h3>
          {lines.map((l, i) => <p key={i} style={{ textAlign: l.who === 'me' ? 'right' : 'left' }}><b>{l.who === 'me' ? 'You' : chat.name}:</b> {l.text}</p>)}
          <div className="row" style={{ gap: 8 }}><input value={msg} onChange={(e) => setMsg(e.target.value)} data-testid="agent-msg" />
            <button disabled={!msg.trim()} onClick={async () => { const m = msg.trim(); setMsg(''); setLines((x) => [...x, { who: 'me', text: m }]); try { const r = await api('POST', `/market/agents/${chat.id}/run`, { message: m }); setLines((x) => [...x, { who: 'agent', text: r.text }]); } catch (e) { setLines((x) => [...x, { who: 'agent', text: errText(e) }]); } }} data-testid="agent-send">Send</button></div></section>
      ) : (
        <>
          <section className="card"><h3>Agents you can use</h3>
            {owned.length + myAgents.filter((a) => a.status === 'approved').length === 0 && <p>You have none yet. Get one from the <a href="/market">Marketplace</a>, or make your own below.</p>}
            {[...owned, ...myAgents.filter((a) => a.status === 'approved')].map((l) => <p key={l.id}>🤖 {l.title} <button className="small" onClick={() => open(l)} data-testid="agent-open">Chat</button></p>)}
          </section>
          <section className="card"><h3>Make an agent to sell</h3>
            <p>You must be a verified marketplace seller. <a href="/market">Apply there first</a>.</p>
            <div style={{ display: 'grid', gap: 8 }}>
              <label>Name <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="a-name" /></label>
              <label>What it is for <input value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} data-testid="a-purpose" /></label>
              <label>Instructions for the helper (up to 600 characters) <textarea rows={4} maxLength={600} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} data-testid="a-instr" /></label>
              <label>First thing it says <input value={f.greeting} onChange={(e) => setF({ ...f, greeting: e.target.value })} data-testid="a-greet" /></label>
              <label>Price in GHS (0 is free) <input value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} inputMode="decimal" /></label>
              {problems.length > 0 && <ul className="msg error">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
              <button disabled={f.name.trim().length < 3 || f.purpose.trim().length < 10 || f.instructions.trim().length < 20 || f.greeting.trim().length < 3} onClick={async () => { setProblems([]); try { await api('POST', '/market/agents', { name: f.name.trim(), purpose: f.purpose.trim(), instructions: f.instructions.trim(), greeting: f.greeting.trim(), licence: f.licence, priceMinor: Math.round(Number(f.price || 0) * 100) }); await mine.load(); } catch (e: any) { setProblems(e.problems?.length ? e.problems : [errText(e)]); } }} data-testid="a-create">Send for review</button>
            </div>
            {myAgents.map((a) => <p key={a.id}>{a.title}: <b>{a.status}</b>{a.reviewNote ? ` (${a.reviewNote})` : ''}</p>)}
          </section>
        </>
      )}
    </div>
  );
}
