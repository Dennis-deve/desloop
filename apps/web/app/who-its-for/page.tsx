import type { Metadata } from 'next';
import { SitePage } from '../site-page';
import { BANDS } from '../../lib/marketing';

export const metadata: Metadata = { title: 'Who desloop Academy is for · desloop Academy', description: 'Learning tech for ages 7 to 12, 13 to 17 and adults, each with a layout and rules that fit their age.', alternates: { canonical: '/who-its-for' } };

export default function Page() {
  return (
    <SitePage path="/who-its-for" eyebrow="Who it is for" title="One platform, every age" intro="A parent creates a child's account. Adults sign up themselves.">
      <section><div className="bands">{BANDS.map(([t, a, c, d]) => <div key={t} className="band" style={{ [`--c`]: c } as React.CSSProperties}><h3>{t}</h3><p className="age">{a}</p><p style={{ margin: 0 }}>{d}</p></div>)}</div></section>
    </SitePage>
  );
}
