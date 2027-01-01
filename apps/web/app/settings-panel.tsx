'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '../lib/api';
import { logout, loadTokens } from '../lib/session';
import { Msg, errText } from './ui-bits';
import { useT } from './use-t';
import { disablePush, enablePush, pushIsOn } from '../lib/push';

export function SettingsPanel() {
  const role = loadTokens()?.role;
  const [isAdult, setIsAdult] = useState(true);
  useEffect(() => { api('GET', '/auth/me').then((m) => setIsAdult(!(m.role === 'student' && m.ageBand !== 'adult'))).catch(() => undefined); }, []);
  return (
    <div data-testid="settings">
      <Reminders role={role} />
      {isAdult && role !== 'platform_admin' && <Contact />}
      {isAdult ? <Mfa /> : <p className="card">Two-step sign-in and payouts are for adult accounts.</p>}
      {isAdult && role !== 'platform_admin' && <Payee />}
      <MyData parent={role === 'parent'} />
    </div>
  );
}

interface ContactInfo { username: string | null; email: string | null; phone: string | null; phoneVerified: boolean; signinEmail: boolean; signinSms: boolean; marketingEmail: boolean; channels: { email: boolean; sms: boolean } }

/** Username, phone and email: how you sign in and where we send messages. */
function Contact() {
  const [c, setC] = useState<ContactInfo | null>(null);
  const [username, setUsername] = useState(''); const [phone, setPhone] = useState(''); const [code, setCode] = useState('');
  const [error, setError] = useState(''); const [ok, setOk] = useState('');
  const load = useCallback(async () => { try { const r = await api<ContactInfo>('GET', '/account/contact'); setC(r); setUsername(r.username ?? ''); setPhone(r.phone ?? ''); } catch (e) { setError(errText(e)); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function save(body: Record<string, unknown>, done: string) { setError(''); setOk(''); try { setC(await api<ContactInfo>('PUT', '/account/contact', body)); setOk(done); } catch (e) { setError(errText(e)); } }
  async function verify() { setError(''); setOk(''); try { setC(await api<ContactInfo>('POST', '/account/contact/phone/verify', { code: code.trim() })); setCode(''); setOk('Phone confirmed. You can now sign in with it.'); } catch (e) { setError(errText(e)); } }
  async function resend() { setError(''); setOk(''); try { await api('POST', '/account/contact/phone/send'); setOk('We sent you a new code.'); } catch (e) { setError(errText(e)); } }
  if (!c) return null;
  return (
    <section className="card" data-testid="contact">
      <h2>📇 Contact and alerts</h2>
      <p style={{ marginTop: 0 }}><small>You can sign in with your username, email or confirmed phone. We send sign-in alerts and important messages to your email and phone.</small></p>
      <div className="stack">
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} maxLength={30} data-testid="contact-username" /></label>
        <button className="ghost" disabled={!username.trim() || username.trim().toLowerCase() === c.username} onClick={() => save({ username: username.trim() }, 'Username saved.')}>Save username</button>
        <label>Phone number<input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="024 123 4567" data-testid="contact-phone" /></label>
        <p style={{ margin: 0 }}>{c.phone ? (c.phoneVerified ? '✅ Confirmed' : '⚠️ Not confirmed yet') : 'No phone added'}</p>
        <button className="ghost" disabled={phone.trim() === (c.phone ?? '')} onClick={() => save({ phone: phone.trim() }, 'Phone saved. We texted you a code.')}>Save phone</button>
        {c.phone && !c.phoneVerified && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
            <label>Code from the text<input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} style={{ width: 130 }} data-testid="contact-code" /></label>
            <button onClick={verify} disabled={code.trim().length !== 6}>Confirm</button>
            <button className="ghost" onClick={resend}>Send a new code</button>
          </div>
        )}
        <p style={{ margin: 0 }}><small>Email: {c.email ?? 'none'}</small></p>
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={c.signinEmail} onChange={(e) => save({ signinEmail: e.target.checked }, 'Saved.')} /> Email me when someone signs in</label>
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={c.signinSms} onChange={(e) => save({ signinSms: e.target.checked }, 'Saved.')} /> Text me when someone signs in (needs a confirmed phone)</label>
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={c.marketingEmail} onChange={(e) => save({ marketingEmail: e.target.checked }, c.marketingEmail ? 'You will not get news emails.' : 'Thank you. You will get our news emails.')} data-testid="contact-marketing" /> Send me news and tips by email. I can stop at any time.</label>
      </div>
      <Msg error={error} ok={ok} />
    </section>
  );
}

function Mfa() {
  const [st, setSt] = useState<{ enabled: boolean; pending: boolean } | null>(null);
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => { try { setSt(await api('GET', '/account/mfa')); } catch (e) { setError(errText(e)); } }, []);
  useEffect(() => { void load(); }, [load]);
  return (
    <section className="card" data-testid="mfa">
      <h2>🔐 Two-step sign-in</h2>
      <p>After your password, sign-in also asks for a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy). It protects your account even if your password leaks. Staff and anyone who gets paid should turn it on.</p>
      <Msg error={error} />
      {st && !st.enabled && !setup && <button onClick={async () => { try { setSetup(await api('POST', '/account/mfa/setup')); setError(''); } catch (e) { setError(errText(e)); } }} data-testid="mfa-start">Turn on</button>}
      {setup && !codes && (
        <>
          <p>In your authenticator app choose <b>Enter a setup key</b> and type this key (spaces do not matter):</p>
          <p><code style={{ fontSize: '1.2rem', wordBreak: 'break-all' }} data-testid="mfa-secret">{setup.secret.match(/.{1,4}/g)?.join(' ')}</code></p>
          <p><small>On a phone you can also <a href={setup.otpauthUrl}>open this link</a> to add it automatically.</small></p>
          <label>Code from the app <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" data-testid="mfa-enable-code" /></label>
          <button onClick={async () => { try { const r = await api('POST', '/account/mfa/enable', { code: code.trim() }); setCodes(r.recoveryCodes); setError(''); await load(); } catch (e) { setError(errText(e)); } }} data-testid="mfa-enable">Check and turn on</button>
        </>
      )}
      {codes && (
        <div className="card reallife" data-testid="mfa-codes">
          <h3>Save your recovery codes now</h3>
          <p>Each one works once if you lose your phone. They will not be shown again.</p>
          <p style={{ columns: 2 }}>{codes.map((c) => <code key={c} style={{ display: 'block' }}>{c}</code>)}</p>
        </div>
      )}
      {st?.enabled && !codes && (
        <>
          <p>✅ Two-step sign-in is on.</p>
          <label>Password <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <label>Code <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" /></label>
          <button className="ghost" onClick={async () => { try { await api('POST', '/account/mfa/disable', { password: pw, code: code.trim() }); setSetup(null); setPw(''); setCode(''); setError(''); await load(); } catch (e) { setError(errText(e)); } }}>Turn off</button>
        </>
      )}
    </section>
  );
}

function Payee() {
  const [p, setP] = useState<any>(null);
  const [f, setF] = useState({ legalName: '', country: 'GH', residency: 'resident', taxId: '', noTaxIdReason: '', method: 'mobile_money', provider: '', account: '' });
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const load = useCallback(async () => { try { setP(await api('GET', '/account/payee')); } catch { /* offline */ } }, []);
  useEffect(() => { void load(); }, [load]);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const body: Record<string, unknown> = { legalName: f.legalName.trim(), country: f.country, residency: f.residency, method: f.method };
  if (f.taxId.trim()) body.taxId = f.taxId.trim(); else body.noTaxIdReason = f.noTaxIdReason.trim();
  if (f.method !== 'paystack') { body.provider = f.provider.trim(); body.account = f.account.trim(); }
  return (
    <section className="card" data-testid="payee">
      <h2>💳 Payout and tax details</h2>
      <p>You only need this if you want to be paid: referral earnings, or selling paid items in the marketplace. We ask for the least we need. Numbers are encrypted, only you and a person at desloop paying you can see them, and every look is recorded. <Link href="/privacy">How we handle this</Link>.</p>
      <Msg error={error} ok={ok} />
      {p?.complete && <p data-testid="payee-saved">✅ Saved for <b>{p.legalName}</b> ({p.country}, {p.residency.replace('_', ' ')}). Tax ID {p.taxIdLast4 ? `ending ${p.taxIdLast4}` : `not given (${p.noTaxIdReason})`}. Paid by {p.method === 'paystack' ? 'Paystack (bank details are held by Paystack)' : `${p.provider}, number ending ${p.accountLast4}`}. You can replace these below.</p>}
      <div style={{ display: 'grid', gap: 8 }}>
        <label>Full legal name <input value={f.legalName} onChange={set('legalName')} data-testid="p-name" /></label>
        <label>Country of tax residence (2 letters) <input value={f.country} maxLength={2} onChange={(e) => setF({ ...f, country: e.target.value.toUpperCase() })} /></label>
        <label>Residency <select value={f.residency} onChange={set('residency')}><option value="resident">Resident in that country</option><option value="non_resident">Not resident</option></select></label>
        <label>Tax identification number (in Ghana, your TIN or Ghana Card PIN) <input value={f.taxId} onChange={set('taxId')} autoComplete="off" data-testid="p-tax" /></label>
        {!f.taxId.trim() && <label>If you have none, why? <input value={f.noTaxIdReason} onChange={set('noTaxIdReason')} placeholder="for example: below the registration threshold" data-testid="p-reason" /></label>}
        <label>How should you be paid? <select value={f.method} onChange={set('method')} data-testid="p-method"><option value="mobile_money">Mobile money</option><option value="bank">Bank transfer</option><option value="paystack">Paystack (marketplace sellers)</option></select></label>
        {f.method !== 'paystack' && <>
          <label>{f.method === 'bank' ? 'Bank name' : 'Network (MTN, Telecel, AirtelTigo)'} <input value={f.provider} onChange={set('provider')} data-testid="p-provider" /></label>
          <label>{f.method === 'bank' ? 'Account number' : 'Mobile money number'} <input value={f.account} onChange={set('account')} inputMode="numeric" autoComplete="off" data-testid="p-account" /></label>
        </>}
        <button onClick={async () => { try { setP(await api('PUT', '/account/payee', body)); setOk('Saved.'); setError(''); setF({ ...f, taxId: '', account: '' }); } catch (e) { setError(errText(e)); } }} data-testid="p-save">Save</button>
      </div>
    </section>
  );
}

function MyData({ parent }: { parent: boolean }) {
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [pw, setPw] = useState('');
  const [why, setWhy] = useState('');
  const [confirm, setConfirm] = useState('');
  const [req, setReq] = useState<{ status: string; scheduledFor: string | null; decisionNote: string | null } | null>(null);
  useEffect(() => { api<typeof req>('GET', '/account/deletion-request').then(setReq).catch(() => undefined); }, []);
  const [kids, setKids] = useState<any[]>([]);
  useEffect(() => { if (parent) api('GET', '/children').then(setKids).catch(() => undefined); }, [parent]);
  return (
    <section className="card" data-testid="mydata">
      <h2>📦 Your data</h2>
      <Msg error={error} ok={ok} />
      <button className="ghost" onClick={async () => {
        try {
          const data = await api('GET', '/account/export');
          const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
          const a = document.createElement('a'); a.href = url; a.download = 'my-desloop-data.json'; a.click(); URL.revokeObjectURL(url);
          setOk('Downloaded.');
        } catch (e) { setError(errText(e)); }
      }} data-testid="export">Download everything we hold about me</button>
      {parent && kids.length > 0 && (
        <>
          <h3>Remove a child's account</h3>
          <p>This deletes the child's learning records, projects and posts. It cannot be undone.</p>
          {kids.map((k) => <p key={k.id}>{k.displayName} <button className="ghost small" onClick={async () => { if (!confirm2(`Delete ${k.displayName}'s account for good?`)) return; try { await api('POST', `/account/children/${k.id}/delete`); setKids(kids.filter((x) => x.id !== k.id)); setOk('Deleted.'); } catch (e) { setError(errText(e)); } }}>Delete</button></p>)}
        </>
      )}
      <h3>Delete my account</h3>
      <p>This removes your profile, posts and anything you shared. We keep only the payment and audit records the law asks us to keep, with your name removed. {parent && 'Remove your children first.'}</p>
      {req && ['pending', 'approved'].includes(req.status) ? (
        <div className="panel-soft" data-testid="del-status">
          <p style={{ marginTop: 0 }}>{req.status === 'pending' ? 'We got your request and will review it soon.' : `Approved. Your account will be erased on ${new Date(req.scheduledFor as string).toLocaleDateString()}.`} Changed your mind?</p>
          <button className="ghost" onClick={async () => { try { setReq(await api('DELETE', '/account/deletion-request')); setOk('Request cancelled. Your account stays.'); } catch (e) { setError(errText(e)); } }} data-testid="del-cancel">Cancel the request</button>
        </div>
      ) : (
        <>
          {req?.status === 'rejected' && <p role="note">Your last request was not approved: {req.decisionNote}</p>}
          <label>Password <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></label>
          <label>Why are you leaving? (optional) <input value={why} maxLength={500} onChange={(e) => setWhy(e.target.value)} /></label>
          <label>Type DELETE to confirm <input value={confirm} onChange={(e) => setConfirm(e.target.value)} data-testid="del-confirm" /></label>
          <button className="ghost" disabled={confirm !== 'DELETE' || !pw} onClick={async () => { try { setReq(await api('POST', '/account/deletion-request', { password: pw, reason: why.trim() || undefined })); setPw(''); setConfirm(''); setOk('Request sent. We will email you, and you can cancel it here until the account is erased.'); } catch (e) { setError(errText(e)); } }} data-testid="del-go">Ask us to delete my account</button>
        </>
      )}
    </section>
  );
}
const confirm2 = (m: string) => (typeof window === 'undefined' ? false : window.confirm(m));

interface Prefs {
  email?: boolean; sms?: boolean; phone?: string | null; leaderboard?: boolean; nudges: boolean; push: boolean; dailyCap: number; quietStart: number; quietEnd: number; tzOffsetMin: number }

/** Learning reminders: phone alerts on or off, and (for a parent) how often and when for each child. */
function Reminders({ role }: { role?: string }) {
  const t = useT();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [phone, setPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [adultSelf, setAdultSelf] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [kids, setKids] = useState<{ id: string; displayName: string }[]>([]);
  const [kidPrefs, setKidPrefs] = useState<Record<string, Prefs>>({});
  useEffect(() => {
    api<Prefs>('GET', '/notify/prefs').then(setPrefs).catch(() => undefined);
    pushIsOn().then(setPhone).catch(() => undefined);
    api('GET', '/auth/me').then((m) => setAdultSelf(m.role === 'student' && m.ageBand === 'adult')).catch(() => undefined);
    if (role === 'parent') api<{ id: string; displayName: string }[]>('GET', '/children').then(async (r) => {
      setKids(r);
      const all: Record<string, Prefs> = {};
      for (const k of r) all[k.id] = await api<Prefs>('GET', `/notify/children/${k.id}/prefs`);
      setKidPrefs(all);
    }).catch(() => undefined);
  }, [role]);
  const tz = -new Date().getTimezoneOffset();
  async function savePrefs(p: Prefs) { try { setPrefs(await api<Prefs>('PUT', '/notify/prefs', { ...p, tzOffsetMin: tz })); setError(''); } catch (e) { setError(errText(e)); } }
  async function saveKid(id: string, p: Prefs) { try { setKidPrefs({ ...kidPrefs, [id]: await api<Prefs>('PUT', `/notify/children/${id}/prefs`, p) }); setError(''); } catch (e) { setError(errText(e)); } }
  return (
    <section className="card" data-testid="reminders">
      <h2>🔔 {t('reminders.title')}</h2>
      <p>A few friendly messages about how learning is going and something you could build next. They stay quiet at night, and never pile up.</p>
      <Msg error={error} ok={msg} />
      {prefs && (
        <>
          <label><input type="checkbox" checked={prefs.nudges} onChange={(e) => savePrefs({ ...prefs, nudges: e.target.checked })} disabled={role === 'student' && !prefs.nudges} /> Learning reminders in the app</label>
          <p>
            {phone
              ? <><span className="chip good">Phone alerts are on</span> <button className="ghost small" onClick={async () => { await disablePush(); setPhone(false); setMsg(''); }}>Turn off on this phone</button></>
              : <button data-testid="push-enable" onClick={async () => {
                  setError(''); setMsg('');
                  try {
                    const r = await enablePush();
                    if (r === 'on') { setPhone(true); setMsg('Phone alerts are on. Messages reach this phone even if it is offline for a while, and arrive when it reconnects.'); }
                    else if (r === 'denied') setError('The browser blocked alerts. You can allow them in the browser or phone settings.');
                    else if (r === 'unsupported') setError('This browser cannot show phone alerts. On iPhone, add desloop to the Home Screen first.');
                    else setError('Phone alerts are not switched on for this site yet. You will still see reminders in the app.');
                  } catch (e) { setError(errText(e)); }
                }}>Turn on phone alerts</button>}
          </p>
          {role !== 'student' || adultSelf ? (
            <div data-testid="grownup-channels" style={{ marginTop: 8 }}>
              <label style={{ display: 'block' }}><input type="checkbox" checked={prefs.email ?? true} onChange={(e) => savePrefs({ ...prefs, email: e.target.checked })} data-testid="pref-email" /> Email me (at most one a day)</label>
              <label style={{ display: 'block' }}><input type="checkbox" checked={!!prefs.sms} onChange={(e) => savePrefs({ ...prefs, sms: e.target.checked })} data-testid="pref-sms" /> Text me (at most one a day)</label>
              <label>Phone number with country code <input value={phoneDraft ?? prefs.phone ?? ''} placeholder="+233201234567" onChange={(e) => setPhoneDraft(e.target.value)} onBlur={() => { if (phoneDraft !== null) { void savePrefs({ ...prefs, phone: phoneDraft.trim() || null }); setPhoneDraft(null); } }} data-testid="pref-phone" /></label>
              {adultSelf && <label style={{ display: 'block' }}><input type="checkbox" checked={!!prefs.leaderboard} onChange={(e) => savePrefs({ ...prefs, leaderboard: e.target.checked })} /> Show my name on adult olympiad leaderboards</label>}
              <small>Children never receive email or text messages.</small>
            </div>
          ) : null}
        </>
      )}
      {kids.map((k) => kidPrefs[k.id] && (
        <div key={k.id} className="card" style={{ marginTop: 8 }}>
          <b>{k.displayName}</b>
          <label style={{ display: 'block' }}><input type="checkbox" checked={kidPrefs[k.id].nudges} onChange={(e) => saveKid(k.id, { ...kidPrefs[k.id], nudges: e.target.checked })} /> Reminders on</label>
          <label>At most per day <select value={kidPrefs[k.id].dailyCap} onChange={(e) => saveKid(k.id, { ...kidPrefs[k.id], dailyCap: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          <label> Quiet from <select value={kidPrefs[k.id].quietStart} onChange={(e) => saveKid(k.id, { ...kidPrefs[k.id], quietStart: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}</select> to <select value={kidPrefs[k.id].quietEnd} onChange={(e) => saveKid(k.id, { ...kidPrefs[k.id], quietEnd: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}</select></label>
        </div>
      ))}
    </section>
  );
}
