# Design notes for Social, Marketplace and Ventures

These three are now built (migration 007, `apps/api/src/grow/`) following the rules below, and they **start switched off**. Each puts people in contact with other people or moves real money, so the rules still need to be reviewed by a lawyer and a child-safeguarding adviser before you switch them on. Items marked "(done, see SAFEGUARDING-POLICY.md)" were held back at first and are now built (clubs, agent sales, investor introductions). This is a starting point for that conversation, not legal advice.

## desloop Social (profiles, communities, teams)
Principles
- **No open contact between children, and none between adults and children.** Children never get direct messages. Adults and minors are never in the same chat, group or comment thread.
- **Separate spaces by age band** (7 to 12, 13 to 17, adults). A learner can only be in their own band's spaces.
- **Show less.** Learner-chosen nickname or first name only, a picked avatar (no uploaded photos), no location, school or contact details anywhere.
- **Everything a child posts is pre-moderated** (an AI check, then a human for anything flagged) before anyone else sees it. Free text for 7 to 12 is limited to choices from a list at first.
- **Reporting and blocking** on every item, a visible safety page, and a response-time target for reports.
- **Parents see and control**: whether the child can take part at all, which communities, a weekly activity summary.
- (done, see SAFEGUARDING-POLICY.md) **Teams and clubs are led by a verified teacher or adult** (an existing verified school or an approved organiser), never by a child.
- Keep the self-harm and distress guard from the AI mentor on every text box, with a path to a trusted adult.
Open questions for the lawyer and adviser: consent rules for children's data under the Ghana Data Protection Act, retention periods, who is the data controller for each community, what must be reported and to whom.

## desloop Marketplace (sell templates, projects, AI agents)
- **Sellers are verified adults (18+) only.** No sales by minors and no payouts to minors. A student's work can be shared by a teacher or parent only with written consent.
- **Review before listing**: automatic checks (malware, copied work, unsafe content), then a human review. Listings can be removed at any time.
- **Money** (later: split payments are not set up; payouts are manual): use Paystack split payments so desloop never holds sellers' funds; platform fee shown up front; refunds and chargebacks policy; sales records for tax, with advice on VAT and income tax treatment.
- **Licences**: every listing carries a clear licence; buyers see what they may and may not do.
- (done, see SAFEGUARDING-POLICY.md) **AI agents for sale** must show what data they use and cannot be sold if they could contact children.

## desloop Ventures (startup mentoring and investor readiness)
- **Adults only.** Mentors are vetted, and conflicts of interest are disclosed.
- **No offers or sales of shares or investments on the platform** until a lawyer confirms the licensing position. At first, Ventures only helps with preparation (pitch, numbers, readiness checklist), which the Startup Studio already starts.
- Introductions to investors happen only with a founder's explicit consent, and no personal data is shared without it.
