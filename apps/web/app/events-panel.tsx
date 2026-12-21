'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Msg, errText } from './ui-bits';

interface Pack { id: string; name: string; priceMinor: number; wasMinor: number | null; currency: string; perks: string[]; best: boolean }
interface Ev { id: string; title: string; tagline: string; startsAt: string; venue: string; mapUrl: string | null; whatsapp: string | null; packages: Pack[] }
const money = (minor: number, cur: string) => `${cur} ${(minor / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, new Date(to).getTime() - now);
  const parts: [string, number][] = [['Days', Math.floor(left / 864e5)], ['Hours', Math.floor(left / 36e5) % 24], ['Mins', Math.floor(left / 6e4) % 60], ['Secs', Math.floor(left / 1e3) % 60]];
  return <div className="ev-count" data-testid="countdown" aria-label="Time until the event">{parts.map(([l, v]) => <div key={l}><b>{String(v).padStart(2, '0')}</b><small>{l}</small></div>)}</div>;
}

/** Public event page: hero and countdown, packages, registration, venue and map, feedback. */
export function EventPage() {
  const [ev, setEv] = useState<Ev | null | undefined>(undefined);
  const [pack, setPack] = useState('');
  const [f, setF] = useState({ mode: 'in_person', name: '', phone: '', email: '' });
  const [rate, setRate] = useState(0);
  const [fb, setFb] = useState({ message: '', name: '' });
  const [ok, setOk] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api('GET', '/events/current').then((r) => setEv(r.event)).catch(() => setEv(null)); }, []);
  if (ev === undefined) return <p>Loading…</p>;
  if (ev === null) return <section className="card"><h2>No event right now</h2><p>When the next event is announced it will appear here.</p></section>;
  const chosen = ev.packages.find((p) => p.id === pack);
  return (
    <div data-testid="event-page">
      <section className="ev-hero">
        <p className="ev-date">{new Date(ev.startsAt).toLocaleDateString(undefined, { dateStyle: 'long' })}{ev.venue ? ` · ${ev.venue}` : ''}</p>
        <h1 className="hero-title">{ev.title}</h1>
        {ev.tagline && <p>{ev.tagline}</p>}
        <Countdown to={ev.startsAt} />
        <p className="row" style={{ justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <a className="btn-link" href="#register">Register now</a>
          <a className="btn-link ghost" href="#packages">See packages</a>
        </p>
      </section>

      <h2 id="packages">Choose your package</h2>
      <div className="ev-packages">
        {ev.packages.map((p) => (
          <section key={p.id} className={`card ev-pack ${p.best ? 'best' : ''}`} data-testid="package">
            {p.best && <span className="ev-badge">Best value</span>}
            <h3>{p.name}</h3>
            <p className="ev-price">{p.wasMinor ? <s>{money(p.wasMinor, p.currency)}</s> : null}{money(p.priceMinor, p.currency)}</p>
            <ul>{p.perks.map((x) => <li key={x}>{x}</li>)}</ul>
            <a className="btn-link small" href="#register" onClick={() => setPack(p.id)}>Choose this</a>
          </section>
        ))}
      </div>

      <h2 id="register">Register</h2>
      <section className="card">
        <Msg error={error} ok={ok} />
        <form onSubmit={async (e) => {
          e.preventDefault(); setError(''); setOk('');
          try { const r = await api('POST', `/events/${ev.id}/register`, { packageId: pack, mode: f.mode, name: f.name.trim(), phone: f.phone.trim(), ...(f.email.trim() ? { email: f.email.trim() } : {}) }); setOk(r.message); }
          catch (err) { setError(errText(err)); }
        }} style={{ display: 'grid', gap: 10 }}>
          <label>Package <select value={pack} onChange={(e) => setPack(e.target.value)} data-testid="ev-package"><option value="">Choose…</option>{ev.packages.map((p) => <option key={p.id} value={p.id}>{p.name} · {money(p.priceMinor, p.currency)}</option>)}</select></label>
          <label>How will you attend? <select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="in_person">In person</option><option value="online">Online</option></select></label>
          <label>Your name <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="ev-name" /></label>
          <label>Phone (WhatsApp if you can) <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" data-testid="ev-phone" /></label>
          <label>Email (optional) <input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          {chosen && <p><b>Total: {money(chosen.priceMinor, chosen.currency)}</b>. The organiser will contact you about payment.</p>}
          <button disabled={!pack || f.name.trim().length < 2 || f.phone.trim().length < 8} data-testid="ev-register">Register</button>
        </form>
      </section>

      <h2>Where and when</h2>
      <section className="card">
        <p>{ev.venue || 'Venue to be announced'} · {new Date(ev.startsAt).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}</p>
        {ev.whatsapp && <p><a className="btn-link ghost small" href={`https://wa.me/${ev.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">💬 Ask on WhatsApp</a></p>}
        {ev.mapUrl && <p><a href={ev.mapUrl} target="_blank" rel="noopener noreferrer">📍 Open the map</a></p>}
      </section>

      <h2>Share your feedback</h2>
      <section className="card">
        <div className="ev-stars" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rate === n} className={rate >= n ? 'on' : ''} onClick={() => setRate(n)} aria-label={`${n} star${n > 1 ? 's' : ''}`}>★</button>)}
        </div>
        <label>What would you like to tell us? <textarea rows={3} value={fb.message} onChange={(e) => setFb({ ...fb, message: e.target.value })} data-testid="ev-fb-text" /></label>
        <label>Your name (optional) <input value={fb.name} onChange={(e) => setFb({ ...fb, name: e.target.value })} /></label>
        <button disabled={rate < 1 || fb.message.trim().length < 3} data-testid="ev-fb-send" onClick={async () => {
          try { await api('POST', `/events/${ev.id}/feedback`, { rating: rate, message: fb.message.trim(), ...(fb.name.trim() ? { name: fb.name.trim() } : {}) }); setOk('Thank you for your feedback.'); setFb({ message: '', name: '' }); setRate(0); }
          catch (err) { setError(errText(err)); }
        }}>Send feedback</button>
      </section>
    </div>
  );
}

/** Admin: create, publish and see registrations. */
export function EventsAdmin() {
  const [list, setList] = useState<any[]>([]);
  const [open, setOpen] = useState<{ id: string; registrations: any[]; feedback: any[] } | null>(null);
  const [f, setF] = useState({ title: '', tagline: '', startsAt: '', venue: '', whatsapp: '', mapUrl: '', pname: '', price: '', was: '', perks: '' });
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const load = useCallback(async () => { try { setList((await api('GET', '/events')).events); } catch (e) { setError(errText(e)); } }, []);
  useEffect(() => { void load(); }, [load]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <section className="card" data-testid="events-admin">
      <h3>Events</h3>
      <p><small>Turn on the Events module in the studio first. The public page is at <a href="/events">/events</a>. Payment is arranged by you with each person; mark them paid here.</small></p>
      <Msg error={error} ok={ok} />
      <ul>{list.map((e) => (
        <li key={e.id}>{e.title} · {new Date(e.startsAt).toLocaleDateString()} · {e.registrations} registered{e.rating ? ` · ${e.rating}★` : ''} · {e.published ? 'published' : 'draft'}{' '}
          <button className="ghost small" onClick={async () => { try { await api('POST', `/events/${e.id}/publish`, { published: !e.published }); await load(); } catch (x) { setError(errText(x)); } }}>{e.published ? 'Unpublish' : 'Publish'}</button>{' '}
          <button className="ghost small" onClick={async () => { try { setOpen({ id: e.id, ...(await api<{ registrations: any[]; feedback: any[] }>('GET', `/events/${e.id}/registrations`)) }); } catch (x) { setError(errText(x)); } }}>Registrations</button></li>
      ))}</ul>
      {open && (
        <div className="card" data-testid="event-regs">
          {open.registrations.length === 0 && <p>No registrations yet.</p>}
          {open.registrations.map((r) => (
            <p key={r.id}>{r.name} · {r.phone}{r.email ? ` · ${r.email}` : ''} · {r.package} · {r.mode === 'online' ? 'online' : 'in person'} · <b>{r.status}</b>{' '}
              {r.status === 'requested' && <button className="ghost small" onClick={async () => { await api('POST', `/events/registrations/${r.id}/paid`); setOpen({ ...open, registrations: open.registrations.map((x) => x.id === r.id ? { ...x, status: 'paid' } : x) }); }}>Mark paid</button>}</p>
          ))}
          {open.feedback.map((x, i) => <p key={i}><small>{'★'.repeat(x.rating)} {x.message}{x.name ? ` (${x.name})` : ''}</small></p>)}
        </div>
      )}
      <h4>New event</h4>
      <form style={{ display: 'grid', gap: 8 }} onSubmit={async (e) => {
        e.preventDefault(); setError(''); setOk('');
        try {
          await api('POST', '/events', {
            title: f.title.trim(), tagline: f.tagline.trim(), startsAt: new Date(f.startsAt).toISOString(), venue: f.venue.trim(),
            ...(f.whatsapp.trim() ? { whatsapp: f.whatsapp.trim() } : {}), ...(f.mapUrl.trim() ? { mapUrl: f.mapUrl.trim() } : {}),
            packages: [{ name: f.pname.trim(), priceMinor: Math.round(Number(f.price) * 100), ...(f.was ? { wasMinor: Math.round(Number(f.was) * 100) } : {}), perks: f.perks.split('\n').map((x) => x.trim()).filter(Boolean), best: false }],
          });
          setOk('Event saved as a draft. Publish it when ready.'); await load();
        } catch (x) { setError(errText(x)); }
      }}>
        <input placeholder="Title" value={f.title} onChange={set('title')} data-testid="evn-title" aria-label="Title" />
        <input placeholder="One-line tagline" value={f.tagline} onChange={set('tagline')} aria-label="Tagline" />
        <input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} data-testid="evn-date" aria-label="Start" />
        <input placeholder="Venue" value={f.venue} onChange={set('venue')} aria-label="Venue" />
        <input placeholder="WhatsApp number, like +233200000000" value={f.whatsapp} onChange={set('whatsapp')} aria-label="WhatsApp" />
        <input placeholder="Map link (https://…)" value={f.mapUrl} onChange={set('mapUrl')} aria-label="Map link" />
        <input placeholder="First package name" value={f.pname} onChange={set('pname')} data-testid="evn-pname" aria-label="Package name" />
        <input placeholder="Price in GHS" inputMode="decimal" value={f.price} onChange={set('price')} data-testid="evn-price" aria-label="Price" />
        <input placeholder="Old price (optional)" inputMode="decimal" value={f.was} onChange={set('was')} aria-label="Old price" />
        <textarea rows={3} placeholder="What is included, one per line" value={f.perks} onChange={set('perks')} aria-label="Perks" />
        <button disabled={f.title.trim().length < 3 || !f.startsAt || f.pname.trim().length < 2 || !(Number(f.price) >= 0) || f.price === ''} data-testid="evn-save">Save event</button>
      </form>
    </section>
  );
}
