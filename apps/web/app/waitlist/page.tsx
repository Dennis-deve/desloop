import type { Metadata } from 'next';
import { SitePage } from '../site-page';
import { JoinForm } from '../waitlist-form';

export const metadata: Metadata = { title: 'Join the waitlist · desloop Academy', description: 'Be first in when desloop Academy opens: tech skills for ages 7 to adult, built for Africa, working offline.', alternates: { canonical: '/waitlist' } };

export default function Page() {
  return (
    <SitePage path="/waitlist" eyebrow="Launch list" title="Be first in when desloop opens" intro="Put your name down and we will email you an invitation before launch day. Early members get the first course free and help us choose what to build next.">
      <section><ul className="labs">
        <li><h3>🧒 For children</h3><p>A parent signs up. Your child learns safely, from age 7.</p></li>
        <li><h3>🧑🏾 For adults</h3><p>Learn at your own pace and build something real.</p></li>
        <li><h3>🏫 For schools</h3><p>Classrooms, progress for teachers and pupil accounts in bulk.</p></li>
      </ul></section>
      <JoinForm mode="users" />
    </SitePage>
  );
}
