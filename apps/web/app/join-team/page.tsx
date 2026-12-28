import type { Metadata } from 'next';
import { SitePage } from '../site-page';
import { JoinForm } from '../waitlist-form';

export const metadata: Metadata = { title: 'Join the team · desloop Academy', description: 'Help build and grow desloop Academy. We are looking for a small founding team in business development, promotion and operations.', alternates: { canonical: '/join-team' } };

export default function Page() {
  return (
    <SitePage path="/join-team" eyebrow="Founding team" title="Help us put desloop in every school and home" intro="We are looking for about three people to help run and grow desloop: business development, schools and community partnerships, and promotion. The terms are agreed in writing with a lawyer, and they include a share of the company.">
      <section className="card">
        <h2 style={{ marginTop: 0 }}>What we are asking</h2>
        <ul>
          <li>About 10 hours a week to begin with, more as the company grows.</li>
          <li>You open doors: schools, churches, community groups, businesses and partners.</li>
          <li>You help decide what we build and how we reach people.</li>
        </ul>
        <h2>What you get</h2>
        <ul>
          <li>A real say in the company, with shares in desloop agreed in writing and earned over time (the usual way is four years, with a one-year first step).</li>
          <li>Honest, regular conversations about money, and pay as soon as the company can afford it.</li>
          <li>Your name on the work you build.</li>
        </ul>
        <p className="note">Nothing here is a promise of pay or shares until you and the company have both signed an agreement. We will explain it plainly and you are welcome to take your own legal advice first.</p>
      </section>
      <JoinForm mode="team" />
    </SitePage>
  );
}
