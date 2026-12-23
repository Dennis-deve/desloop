'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Logo } from './logo';
import { LookToggle } from './look-toggle';
import { LanguagePicker } from './language-picker';
import { useT } from './use-t';
import { Loop } from './mascot';

import { SiteLinks } from './site-links';

export function Landing() {
  const t = useT();
  const [event, setEvent] = useState<{ title: string; startsAt: string } | null>(null);
  useEffect(() => { api('GET', '/events/current').then((r) => setEvent(r.event)).catch(() => undefined); }, []);
  useEffect(() => { document.body.classList.add('landing-on'); return () => document.body.classList.remove('landing-on'); }, []);
  return (
    <div className="landing">
      <header className="brandbar"><a href="/" aria-label="desloop home"><Logo height={36} /></a><span className="row" style={{ gap: 8, flexWrap: 'wrap' }}><LanguagePicker /><LookToggle /><a className="btn-link ghost" href="/signin">{t('signin.title')}</a></span></header>

      <SiteLinks />

      {event && (
        <p className="card" data-testid="event-banner" style={{ textAlign: 'center' }}>
          📅 <b>{event.title}</b> · {new Date(event.startsAt).toLocaleDateString(undefined, { dateStyle: 'long' })} · <a href="/events">See the event and register</a>
        </p>
      )}

      <section className="hero-grid" style={{ marginTop: 8 }}>
        <div>
          <p className="eyebrow">Learn · Build · Launch</p>
          <h1>Learn real technology skills. <span className="gradient-text">Build things that matter.</span></h1>
          <p className="lead">For ages 7 to 77. Made for Africa first, so it works on a phone, on a slow connection, and with no connection at all.</p>
          <div className="cta-row"><a className="btn-link" href="/signup" data-testid="cta-start">{t('landing.start')}</a><a className="btn-link ghost" href="/how-it-works">{t('landing.how')}</a></div>
        </div>
        <div className="codepanel" aria-label="Example of a lesson working offline">
          <header><span>robot-dance.js</span><span className="tag">● offline</span></header>
          <pre>{`for (let i = 0; i < 4; i++) {
  robot.forward();
  robot.turnRight();
}
robot.say("I can dance!");`}</pre>
          <div className="mentor"><Loop size={28} mood="think" className="" /> <b>Mentor:</b> What shape does the robot walk? Try changing the 4.</div>
        </div>
      </section>

      <section id="how">
        <p className="eyebrow">Explore</p>
        <h2>Everything in one place, one page at a time</h2>
        <ul className="labs">
          <li><h3>How it works</h3><p>Learn, build, showcase, compete and launch: the desloop loop.</p><a href="/how-it-works">See how it works →</a></li>
          <li><h3>Who it is for</h3><p>Ages 7 to 12, 13 to 17, and adults, each with their own layout.</p><a href="/who-its-for">Find your group →</a></li>
          <li><h3>Labs and studios</h3><p>Code, web, games, robots, data, AI, design and more.</p><a href="/labs">Browse the labs →</a></li>
          <li><h3>Offline first</h3><p>What works with no internet, and what needs it.</p><a href="/offline-learning">Read more →</a></li>
        </ul>
      </section>

      <section id="start" style={{ scrollMarginTop: 16 }}>
        <p className="eyebrow">Get started</p>
        <h2>Sign in or create your account</h2>
      </section>
    </div>
  );
}

export function LandingFooter() {
  return (
    <footer className="foot">
      <p>desloop Academy by Destech Solutions. Children sign in with the username their parent made for them. Adults can sign up themselves.</p>
      <nav aria-label="More about desloop" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
        <a href="/guides">Free guides</a><a href="/safety">Child safety</a><a href="/community-rules">Community rules</a><a href="/referral-terms">Earn by sharing</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/signin">Sign in</a>
      </nav>
    </footer>
  );
}
