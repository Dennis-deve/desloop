# Briefing for your lawyer

> You are not a lawyer, and nothing here is legal advice. The DesLoop planning documents say legal templates must be lawyer-reviewed and that candidates must not receive strategy, financial or architecture documents before an NDA. Share this briefing, the drafts, and only the parts of the code the lawyer needs, under a signed NDA.

## Documents to review
| Draft | What it covers |
|---|---|
| `docs/legal/PRIVACY-POLICY.md` (and `/privacy`) | Data collected, children, AI, sharing, rights, retention |
| `docs/legal/TERMS-OF-USE.md` (and `/terms`) | Rules for parents, adults, schools, marketplace, ventures |
| `apps/web/app/referral-terms` (`/referral-terms`) | Earn by sharing; check it is not a pyramid or multi-level scheme |
| `docs/legal/PAYOUT-AND-TAX.md` | What payout and tax details are collected and held |
| `docs/SAFEGUARDING-POLICY.md` | Who sees what, escalation, reporting |
| `/community-rules` and `/safety` pages | Public safety wording |
| Corporate Charter (created earlier in the Drive folder) | Governance |

## Questions only a lawyer can answer
1. **Act 843 and children.** Is children's data "special personal data"? What parental-consent proof and notice do we need? Is the checkbox plus parent account enough?
2. **Registration.** Data controller registration with the Data Protection Commission: timing, fees, and renewal. What do we state as the controller and processors?
3. **Cross-border transfers.** AI providers and hosts are outside Ghana. What clauses and notices are needed?
4. **Retention.** Confirm 7 years (learner), 10 years (financial), 5 years (audit). What for safeguarding records?
5. **Reporting duties.** What must we report about a child at risk, to whom (DOVVSU, Department of Social Welfare, police), and when?
6. **Vetting adults.** What background checks are lawful and expected for moderators, club leaders and the safeguarding lead (police clearance, references)? Does anything stop us checking?
7. **Age gate.** The 18+ confirmation is a tick box. Is that enough for adults, marketplace sellers, investors and recruiters?
8. **Referral programme.** Consumer-protection and advertising rules; classification; disclosure wording.
9. **Marketplace and agents.** Seller terms, our liability for user content, IP and takedowns, fee and VAT.
10. **Investor introductions.** Confirm that introductions only are not a regulated activity under securities rules.
11. **Tax.** Withholding tax, VAT and non-residents (see payout document).
12. **Consumer terms.** Refunds, auto-renewal, cancellation, limits of liability.
13. **School contracts.** Data processing agreement template for schools.
14. **AI.** Disclosure duties, and responsibility when the AI gives wrong advice to a child.
15. **Breach notification.** Timeline and content.

## Facts about the software the lawyer can rely on
- Child accounts have no email or phone. No private messaging exists.
- Cases hold no message text. The AI adviser can only raise risk and can never close a case.
- Card data is never stored. Tax IDs and account numbers are encrypted at rest.
- Deletion anonymises the account. Data export is built.
- Not built: automated deletion of learner, financial and safeguarding records (only short-lived operational data is cleaned up, off by default), email or SMS notices, hard age verification.
