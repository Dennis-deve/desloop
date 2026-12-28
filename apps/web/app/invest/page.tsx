import type { Metadata } from 'next';
import { SitePage } from '../site-page';
import { JoinForm } from '../waitlist-form';

export const metadata: Metadata = { title: 'Partners and investors · desloop Academy', description: 'Talk to desloop Academy about partnering, investing or promoting the platform in your community.', alternates: { canonical: '/invest' } };

export default function Page() {
  return (
    <SitePage path="/invest" eyebrow="Partners" title="Back tech education that works for everyone" intro="desloop Academy teaches children and adults real technology skills, on a phone, on a slow connection and offline. If you would like to partner, invest or promote it where you live, tell us a little and we will reply personally.">
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Please read</h2>
        <p>This page is <b>not an offer of shares</b> and is not a request for money. Under Ghana law a private company may not invite the public to buy its shares. We only talk to interested people one to one, and any investment would be agreed in writing, with a lawyer, after those conversations.</p>
      </section>
      <JoinForm mode="invest" />
    </SitePage>
  );
}
