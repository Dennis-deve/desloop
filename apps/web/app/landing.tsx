'use client';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Logo } from './logo';
import { LookToggle } from './look-toggle';
import { LanguagePicker } from './language-picker';
import { useT } from './use-t';
import { Loop } from './mascot';

const STEPS = [
  ['01', 'Learn', 'Short lessons with a quiz and a real-life explanation at every step.'],
  ['02', 'Build', 'Make real things in labs for code, websites, games, robots, data and design.'],
  ['03', 'Showcase', 'Keep your projects and turn them into a portfolio or CV.'],
  ['04', 'Compete', 'Weekly personal challenges today. Team contests come later.'],
  ['05', 'Launch', 'Turn an idea into a plan with the Startup Studio, then work out if it makes money.'],
];
const BANDS = [
  ['Junior innovators', 'Ages 7 to 12', '#22d3ee', 'Playful lessons, a friendly mascot and big buttons. A parent creates the account and sees the progress.'],
  ['Emerging builders', 'Ages 13 to 17', '#a855f7', 'Real tools, a CV and portfolio builder with privacy protections, and projects that look good to employers.'],
  ['Professional learners', '18 and over', '#fb923c', 'Sign up yourself. A calmer layout, practical examples from work and business, and a CV builder with experience.'],
];
const LIVE = [
  ['Learn', 'Lessons with quizzes and a "why this matters" at every step.'],
  ['Coding lab', 'Python and JavaScript that run on your device, even offline.'],
  ['Web builder', 'HTML, CSS and JavaScript with a live preview.'],
  ['Game studio', 'Change real, playable games and see the result at once.'],
  ['AI Studio', 'Write instructions for your own AI helper and chat with it.'],
  ['Robotics lab', 'Program a virtual robot with blocks, up to loops.'],
  ['Data lab', 'Charts, averages and what they mean, on practice or your own data.'],
  ['ML lab', 'Teach a computer from your examples and test it.'],
  ['Network lab', 'Lay cables, send packets, design backup routes.'],
  ['Design studio', 'Posters, logos and cards you can download.'],
  ['Careers', 'CV and portfolio builder, and interview practice.'],
  ['Weekly challenges', 'Personal goals with no ranking of children.'],
  ['Creator studio', 'Stories, scripts and posts with a clear checklist.'],
  ['Cyber range', 'Safe, defensive security practice, with rules by age.'],
  ['Startup studio', 'A business plan and a break-even calculator.'],
  ['Product studio', 'User stories, priorities and a to-do board.'],
  ['Mobile studio', 'Design an app and tap through it like a real phone.'],
  ['IoT lab', 'Program a smart farm with if-this-then-that rules.'],
  ['Cloud and DevOps labs', 'Autoscaling and build-test-deploy pipelines.'],
  ['Social', 'Moderated, age-separated communities. A parent switches it on. No private messages.'],
  ['Marketplace', 'Verified adults share templates and projects. Every listing is reviewed.'],
  ['Ventures', 'Readiness checklist, pitch and vetted mentors for adult founders.'],
  ['Earn by sharing', 'Adults share a link and earn a small commission on families who join and pay. One level only.'],
  ['Clubs', 'Led by vetted adults, one age group per club, no private messages. A parent switches it on.'],
  ['AI agents', 'Adults share AI helpers. Each is checked by rules and a person, and cannot contact children.'],
  ['Investor introductions', 'Ready founders can ask to meet vetted investors. Introductions only, no shares or money handled.'],
  ['Talent', 'Adults can choose to be found by verified recruiters. Nobody under 18 is listed.'],
  ['Blockchain lab', 'How a chain of blocks makes tampering obvious. No money involved.'],
  ['XR studio', 'Build and look around a 3D scene.'],
  ['Simulation lab', 'Tune a world of rabbits and foxes and see what happens.'],
];
const SOON = [
  ['Real tools', 'Real MQTT, containers, Git and mobile builds, beyond the simulators.'],
];
const OFFLINE: [string, string][] = [
  ['Lessons and quizzes', 'Yes. Saved on your device, progress syncs when you reconnect.'],
  ['Python and JavaScript lab', 'Yes, after the first load.'],
  ['Web, game, design, robotics, data, ML and network labs', 'Yes.'],
  ['CV and portfolio', 'Yes. It stays on your device until you download it.'],
  ['AI mentor and AI Studio', 'Needs internet. Built-in hints help offline.'],
  ['Payments', 'Needs internet.'],
];

export function Landing() {
  const t = useT();
  const [event, setEvent] = useState<{ title: string; startsAt: string } | null>(null);
  useEffect(() => { api('GET', '/events/current').then((r) => setEvent(r.event)).catch(() => undefined); }, []);
  useEffect(() => { document.body.classList.add('landing-on'); return () => document.body.classList.remove('landing-on'); }, []);
  return (
    <div className="landing">
      <header className="brandbar"><Logo height={36} /><span className="row" style={{ gap: 8, flexWrap: 'wrap' }}><LanguagePicker /><LookToggle /><a className="btn-link ghost" href="/signin">{t('signin.title')}</a></span></header>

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
          <div className="cta-row"><a className="btn-link" href="/signup" data-testid="cta-start">{t('landing.start')}</a><a className="btn-link ghost" href="#how">{t('landing.how')}</a></div>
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
        <p className="eyebrow">How it works</p>
        <h2>The desloop loop</h2>
        <ol className="steps">{STEPS.map(([n, t, d]) => <li key={n}><span className="n">{n}</span><h3>{t}</h3><p>{d}</p></li>)}</ol>
      </section>

      <section>
        <p className="eyebrow">Who it is for</p>
        <h2>One platform, every age</h2>
        <div className="bands">{BANDS.map(([t, a, c, d]) => <div key={t} className="band" style={{ ['--c' as string]: c }}><h3>{t}</h3><p className="age">{a}</p><p style={{ margin: 0 }}>{d}</p></div>)}</div>
      </section>

      <section>
        <p className="eyebrow">Labs</p>
        <h2>What you can do today</h2>
        <ul className="labs">
          {LIVE.map(([t, d]) => <li key={t}><span className="status live">Live now</span><h3>{t}</h3><p>{d}</p></li>)}
          {SOON.map(([t, d]) => <li key={t}><span className="status soon">In development</span><h3>{t}</h3><p>{d}</p></li>)}
        </ul>
      </section>

      <section>
        <p className="eyebrow">Offline first</p>
        <h2>Learning does not stop when the internet does</h2>
        <div className="table-wrap"><table className="compare"><thead><tr><th>Feature</th><th>Offline?</th></tr></thead><tbody>{OFFLINE.map(([f, o]) => <tr key={f}><td>{f}</td><td>{o}</td></tr>)}</tbody></table></div>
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
