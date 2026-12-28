import { LEGAL } from '../lib/legal';
import { Logo } from './logo';

const COLUMNS: { title: string; links: [string, string][] }[] = [
  { title: 'Learn', links: [['/how-it-works', 'How it works'], ['/curriculum', 'Courses'], ['/labs', 'Labs and studios'], ['/offline-learning', 'Learning offline'], ['/guides', 'Free guides'], ['/events', 'Events']] },
  { title: 'For everyone', links: [['/who-its-for', 'Children, teens and adults'], ['/signup', 'Create an account'], ['/signin', 'Sign in'], ['/refer', 'Earn by sharing'], ['/waitlist', 'Join the launch list']] },
  { title: 'Company', links: [['/join-team', 'Join the team'], ['/invest', 'Partners and investors'], ['/safety', 'Child safety'], ['/community-rules', 'Community rules']] },
  { title: 'Legal', links: [['/privacy', 'Privacy policy'], ['/terms', 'Terms of use'], ['/referral-terms', 'Referral terms'], ['/safety', 'Safeguarding']] },
];

/** The footer on every public page: who we are, where to go, and how to reach us. Drawn on the server, so it works without JavaScript. */
export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="sitefoot" aria-label="Site footer">
      <div className="sitefoot-top">
        <div className="sitefoot-brand">
          <a href="/" aria-label="desloop home"><Logo height={34} /></a>
          <p>Real technology skills for ages 7 to adult. Built in Africa, working on a phone, on a slow connection and offline.</p>
          <p className="sitefoot-cta"><a className="btn-link" href="/waitlist">Join the launch list</a></p>
        </div>
        <nav className="sitefoot-cols" aria-label="More about desloop">
          {COLUMNS.map((c) => (
            <div key={c.title}><h2>{c.title}</h2><ul>{c.links.map(([href, label]) => <li key={href + label}><a href={href}>{label}</a></li>)}</ul></div>
          ))}
        </nav>
      </div>
      <div className="sitefoot-trust">
        <span>🔒 Children&apos;s accounts are made by a parent</span><span>🚫 No private messages to children</span><span>📴 Works offline</span><span>🇬🇭 Made in Ghana for Africa</span>
      </div>
      <div className="sitefoot-bottom">
        <p>© {year} desloop Academy, a product of {LEGAL.operator}.{LEGAL.registration ? ` Registered company no. ${LEGAL.registration}.` : ''}{LEGAL.dpcNumber ? ` Data Protection Commission registration ${LEGAL.dpcNumber}.` : ''} All rights reserved.</p>
        <p>{LEGAL.email ? <>Contact: <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a></> : <>Contact us through the <a href="/join-team">team page</a> or <a href="/invest">partners page</a>.</>}</p>
      </div>
    </footer>
  );
}
