import type { Metadata } from 'next';
import { SitePage } from '../site-page';
import { LIVE, SOON } from '../../lib/marketing';

export const metadata: Metadata = { title: 'Labs and studios · desloop Academy', description: 'Coding, web, game, AI, robotics, data, ML, network, design and startup labs that run on a phone.', alternates: { canonical: '/labs' } };

export default function Page() {
  return (
    <SitePage path="/labs" eyebrow="Labs" title="What you can do today" intro="Every lab runs in the browser, and most work offline.">
      <section><ul className="labs">
        {LIVE.map(([t, d]) => <li key={t}><span className="status live">Live now</span><h3>{t}</h3><p>{d}</p></li>)}
        {SOON.map(([t, d]) => <li key={t}><span className="status soon">In development</span><h3>{t}</h3><p>{d}</p></li>)}
      </ul></section>
    </SitePage>
  );
}
