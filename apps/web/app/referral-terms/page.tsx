import type { Metadata } from 'next';
import { PublicPage } from '../public-page';
export const metadata: Metadata = { title: 'Earn by sharing · desloop', description: 'How to earn by sharing desloop Academy, and the rules for the referral program.', alternates: { canonical: '/referral-terms' } };
export default function Page() {
  return (
    <PublicPage title="Earn by sharing desloop">
      <p>Anyone aged 18 or older can share desloop and earn a small commission when the people they invite become paying families. Teachers, parents, adult learners and anyone else can take part.</p>
      <h2>How it works</h2>
      <ol>
        <li>Create an account and open <b>Earn by sharing</b> to get your personal link.</li>
        <li>Someone signs up using your link.</li>
        <li>When they pay for a plan, you earn a percentage of what they pay, for a limited number of months. The exact percentage and months are shown on your Earn by sharing page.</li>
        <li>Commissions wait through a holding period in case of refunds. Then they become payable. desloop pays approved earnings to you on a regular schedule.</li>
      </ol>
      <h2>What it is not</h2>
      <ul>
        <li><b>It is not a job and it is not guaranteed income.</b> Many people will earn nothing. Never tell anyone they will earn a living from it.</li>
        <li><b>One level only.</b> You earn only on people you invited yourself. You do not earn on people they invite, and you cannot be paid for recruiting other promoters.</li>
        <li>You cannot earn on your own account, or on accounts you control.</li>
        <li>Marketplace sales and free accounts do not earn commission.</li>
      </ul>
      <h2>Rules for sharing</h2>
      <ul>
        <li>Be honest. Do not make claims about desloop that are not true. Say that you earn a commission when you share your link.</li>
        <li>Do not spam, and do not send messages to children. Do not target anyone under 18.</li>
        <li>Do not use misleading ads, fake reviews or other people's names and logos.</li>
        <li>Self-referral, fake accounts and payments made only to earn commission are fraud. We cancel those commissions and can close accounts.</li>
      </ul>
      <h2>Payment and tax</h2>
      <p>Earnings are paid after the holding period, once they pass the minimum payout. You are responsible for any tax on what you earn. desloop may ask for details needed to pay you.</p>
      <p><small>Draft: this must be reviewed by a lawyer (including Ghana consumer-protection and tax rules) before the program opens.</small></p>
    </PublicPage>
  );
}
