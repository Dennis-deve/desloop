import type { Metadata } from 'next';
import { PublicPage } from '../public-page';
export const metadata: Metadata = { title: 'Community rules · desloop', description: 'The community rules for desloop Academy: be kind, stay safe, share your own work.', alternates: { canonical: '/community-rules' } };
export default function Page() {
  return (
    <PublicPage title="Community rules">
      <p>These rules apply to everyone on desloop Social, the Marketplace and Ventures. Be kind and be careful.</p>
      <ol>
        <li><b>Be kind.</b> No bullying, insults, hate or put-downs about who someone is.</li>
        <li><b>Keep it private.</b> Never share your full name, address, school, phone number, email or other accounts. Never ask others for theirs.</li>
        <li><b>Stay in your space.</b> Do not try to contact people in other age groups, and do not try to move a chat to another app.</li>
        <li><b>Share only your own work.</b> Do not post or sell work that belongs to someone else.</li>
        <li><b>No adult content, violence or dangerous instructions.</b></li>
        <li><b>No hacking.</b> Practice in the Cyber Range only. Never try things on real systems or other people's accounts.</li>
        <li><b>No spam and no selling in Social.</b> Sell only in the Marketplace.</li>
        <li><b>Tell the truth about who you are.</b> Do not pretend to be someone else, and do not pretend to be a different age.</li>
        <li><b>Report problems.</b> Use the Report button. You will never get in trouble for reporting in good faith.</li>
      </ol>
      <h2>What happens if rules are broken</h2>
      <p>A moderator can remove a post, a listing or a mentor profile, and can stop an account using these spaces. Serious problems, especially anything that puts a child at risk, are taken further.</p>
      <p><small>Draft: have a lawyer review before launch.</small></p>
    </PublicPage>
  );
}
