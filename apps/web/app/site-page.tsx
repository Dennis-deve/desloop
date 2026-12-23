import type { ReactNode } from 'react';
import { LandingFooter } from './landing';
import { Logo } from './logo';
import { SiteLinks } from './site-links';

/** A public page of its own, with the same header, links and footer as the front page. */
export function SitePage({ path, eyebrow, title, intro, children }: { path: string; eyebrow: string; title: string; intro: string; children: ReactNode }) {
  return (
    <div className="landing">
      <header className="brandbar"><a href="/" aria-label="desloop home"><Logo height={36} /></a><span className="row" style={{ gap: 8 }}><a className="btn-link ghost" href="/signin">Sign in</a><a className="btn-link" href="/signup">Start</a></span></header>
      <SiteLinks current={path} />
      <section>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="lead">{intro}</p>
      </section>
      {children}
      <section><div className="cta-row"><a className="btn-link" href="/signup">Start building</a><a className="btn-link ghost" href="/">Back to the front page</a></div></section>
      <LandingFooter />
    </div>
  );
}
