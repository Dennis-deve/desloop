import type { Metadata } from 'next';
import { PublicPage } from '../public-page';
import { LEGAL } from '../../lib/legal';
export const metadata: Metadata = { title: 'Privacy policy · desloop', description: 'How desloop Academy collects, uses and protects personal data, including children\u2019s data.', alternates: { canonical: '/privacy' } };
export default function Page() {
  return (
    <PublicPage title="Privacy policy">
      <h2>Who we are</h2>
      <p>desloop Academy is run by {LEGAL.operator}{LEGAL.registration ? ` (${LEGAL.registration})` : ''}.{LEGAL.email ? ` Privacy contact: ${LEGAL.email}.` : ''}{LEGAL.dpcNumber ? ` Data Protection Commission registration: ${LEGAL.dpcNumber}.` : ''}</p>
      <h2>What we collect</h2>
      <ul>
        <li><b>Parents, teachers and adults:</b> email, username, phone number (confirmed with a text code), name, a password kept only as a one-way hash, and your age band. You can sign in with any of the three.</li>
        <li><b>Schools:</b> pupil name, age band and class, a record that the school holds parental consent, and a teacher's attendance register. A parent linked to a child is told in the app if the child is marked absent.</li>
        <li><b>Children:</b> a username chosen with the parent, a display name, an age band. No email, phone number or photo is needed.</li>
        <li><b>Learning:</b> lessons, quiz answers, projects and certificates, so progress syncs and parents and teachers can see it.</li>
        <li><b>AI mentor and AI Studio:</b> what is asked and the reply, with a safety check. We do not send the learner's name, email or school to AI providers.</li>
        <li><b>Safety:</b> if a message suggests a child may need help, we record only that it happened and when, not the message.</li>
        <li><b>Payments:</b> plan, amount and status. Card details go to Paystack and never reach us.</li>
        <li><b>Adults who earn money:</b> legal name, country, tax details and payout details, kept encrypted.</li>
        <li><b>Technical:</b> IP address and device details in logs, failed sign-in attempts, a count of AI questions per person per day (not the questions), error records with personal details removed, and an audit log of staff actions.</li>
      </ul>
      <p>We do not sell personal data and we show no advertising. We never send emails or texts to children.</p>
      <h2>Emails and texts</h2>
      <p>Account messages (sign-in alerts, confirmation codes, notices about your account or your child's class) go to adults by email and text. You can switch off sign-in alerts by email and by text in Settings. News and tips are sent only if you ticked the box in Settings or joined our waitlist, and every one has a one-click unsubscribe link. Unsubscribing never stops account messages.</p>
      <h2>Children</h2>
      <p>A parent or guardian creates and controls a child's account. Children cannot send private messages. Social features are off unless a parent turns them on, and children only meet children of their own age band. A school administrator sees counts only. A parent can see, download and delete everything about their child.</p>
      <h2>AI</h2>
      <p>The AI can make mistakes. A person always makes the final decision on a safety concern. The AI never closes a case or punishes anyone.</p>
      <h2>Who we share with</h2>
      <p>Paystack (payments), our email and text-message providers (to deliver messages to you), a bot-check service, our hosting and AI providers (who receive only what is needed to answer, never a learner's name, email or school), schools and teachers as above, and the authorities where the law requires or to protect a child. We never give a recruiter or investor your email unless you choose to share it.</p>
      <h2>Safety records</h2>
      <p>Only a named safeguarding lead can see who a safety case is about, and every view is logged.</p>
      <h2>How long we keep data</h2>
      <p>Sent emails and texts are deleted automatically. Deletion requests are reviewed by our team and carried out after a waiting period of up to 30 days (normally 7), during which you can cancel. Encrypted backups are kept for up to 90 days, so a deleted account can remain in a backup until it expires; if we restore a backup we delete again anything deleted after it was made. Learner records are kept while the account is open, and up to 7 years after a school-linked account closes. Financial records are kept for 10 years and audit logs for 5 years. Safety records are kept only as long as needed to protect a child and as the law requires, and a safeguarding lead decides before any are removed. Short-lived technical data, such as old sign-in tokens, notifications and sent emails and texts, is deleted automatically. When you delete an account we remove or blank your details and keep only the records the law requires.</p>
      <h2>Your rights</h2>
      <p>You can see, correct, download or delete your data, object to how we use it, or complain to the Data Protection Commission of Ghana. In the app: Settings, then My data. {LEGAL.email ? ` Or write to ${LEGAL.email}.` : ''}</p>
      <h2>Security</h2>
      <p>Passwords are hashed, tax and payout details are encrypted, staff access is limited and logged, and staff can use two-step sign-in. We will tell you about a serious breach as the law requires.</p>
      <h2>Storage on your device</h2>
      <p>desloop saves your sign-in and lessons on your device so it works offline. We use no advertising cookies.</p>
    </PublicPage>
  );
}
