import type { Metadata } from 'next';
import { SitePage } from '../site-page';
import { STEPS } from '../../lib/marketing';

export const metadata: Metadata = { title: 'How desloop Academy works · desloop Academy', description: 'Short lessons, real projects, a portfolio, weekly challenges and a startup studio: the desloop learning loop.', alternates: { canonical: '/how-it-works' } };

export default function Page() {
  return (
    <SitePage path="/how-it-works" eyebrow="How it works" title="The desloop loop" intro="Five steps that repeat, so every lesson ends with something you made.">
      <section><ol className="steps">{STEPS.map(([n, t, d]) => <li key={n}><span className="n">{n}</span><h3>{t}</h3><p>{d}</p></li>)}</ol></section>
    </SitePage>
  );
}
