import type { Metadata } from 'next';
import { PublicPage } from '../public-page';
export const metadata: Metadata = { title: 'Child safety · desloop', description: 'How desloop Academy keeps children safe: moderation, safeguarding, AI limits and parent controls.', alternates: { canonical: '/safety' } };
export default function Page() {
  return (
    <PublicPage title="How desloop keeps children safe">
      <p>desloop is for learners from 7 to adult. Children's safety comes before everything else. This page says plainly what we do and what we do not do.</p>
      <h2>What we do</h2>
      <ul>
        <li><b>Parents are in charge.</b> A parent or guardian creates a child's account and chooses whether the child can use desloop Social. It is off until the parent switches it on, and the parent can switch it off at any time.</li>
        <li><b>Age groups stay apart.</b> Children aged 7 to 12, teens aged 13 to 17 and adults each have their own spaces. They cannot read or post in each other's.</li>
        <li><b>No private messages.</b> There are no direct messages and no way for a stranger to contact a child.</li>
        <li><b>Children 7 to 12 post from a fixed list</b> of friendly phrases. They cannot type free text.</li>
        <li><b>A person checks teen posts</b> before anyone else sees them. Anyone can report a post, and reported posts are hidden until a person has looked.</li>
        <li><b>Contact details are blocked.</b> Emails, phone numbers, links and other app names cannot be posted.</li>
        <li><b>Only a first name and a picture of an animal</b> are ever shown to other people.</li>
        <li><b>If a child writes something that worries us,</b> the message is not posted and they are asked to talk to a trusted adult.</li>
        <li><b>The marketplace and mentoring are for adults only.</b> Children cannot buy, sell or be introduced to anyone.</li>
        <li><b>The Cyber Range teaches defence only.</b> Everything in it is a made-up practice exercise.</li>
      </ul>
      <h2>What we cannot promise</h2>
      <p>No system is perfect. Our checks catch many problems, not all. That is why a person reviews teen posts and why every post can be reported.</p>
      <h2>Worried about a child?</h2>
      <p>If a child is in danger right now, call your local emergency number. To tell us about a post or a person, use the Report button, or contact the desloop team through the details your school or parent portal gives you.</p>
      <p><small>Draft for review by a child-safeguarding adviser before launch.</small></p>
    </PublicPage>
  );
}
