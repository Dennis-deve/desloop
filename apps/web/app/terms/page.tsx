import type { Metadata } from 'next';
import { PublicPage } from '../public-page';
import { LEGAL } from '../../lib/legal';
export const metadata: Metadata = { title: 'Terms of use · desloop', description: 'The terms for using desloop Academy: accounts, payments, content and community conduct.', alternates: { canonical: '/terms' } };
export default function Page() {
  return (
    <PublicPage title="Terms of use">
      <p>These terms are between you and {LEGAL.operator}, which runs desloop Academy. They are governed by the laws of Ghana.</p>
      <h2>Who can use desloop</h2>
      <p>Children aged 7 to 17 can use desloop only through an account created by a parent or guardian, who accepts these terms for them. Adults (18 and over) can create their own account and must be truthful about their age. Schools use desloop through an administrator with the school's authority. Keep your password private.</p>
      <h2>Learning and AI</h2>
      <p>Lessons are for learning. The AI can be wrong and is not a teacher, doctor, lawyer or counsellor. If you are in danger, contact emergency services or a trusted adult.</p>
      <h2>Behaviour</h2>
      <p>Follow the <a href="/community-rules">community rules</a>. Do not harass anyone, share private details, try to contact children, cheat, or attack other systems. We may remove content, limit features or close accounts, and a person decides serious cases.</p>
      <h2>Your content</h2>
      <p>You own what you make. You let us store and show it as needed to run the features you use and to show it to the people you choose.</p>
      <h2>Payments</h2>
      <p>Paid plans are billed through Paystack, with the price shown before you pay. A plan covers the period shown and does not renew by itself: you choose when to pay again. If you think you were charged by mistake, tell us and we will look into it.</p>
      <h2>Marketplace, agents, clubs, ventures and talent</h2>
      <ul>
        <li>Only verified adults can sell. Listings and AI agents are reviewed. We take a fee on paid sales, and you must set up payout details first. You are responsible for your own taxes.</li>
        <li>Clubs are led by vetted adults, with no private messages.</li>
        <li><b>Ventures and investor introductions are introductions only.</b> desloop does not offer shares or investments, is not a broker and gives no financial advice. Any deal is between the people involved.</li>
        <li>Talent profiles are for adults who opt in.</li>
      </ul>
      <h2>Earn by sharing</h2>
      <p>See the <a href="/referral-terms">earn by sharing terms</a>. It is not a job and income is not guaranteed.</p>
      <h2>Limits, ending and changes</h2>
      <p>We work to keep desloop available and safe but cannot promise it never fails. Nothing in these terms limits any right you have under the law. You can delete your account at any time. We may suspend accounts that break these terms. We will tell you in the app before terms change. {LEGAL.email ? `Contact: ${LEGAL.email}.` : ''}</p>
    </PublicPage>
  );
}
