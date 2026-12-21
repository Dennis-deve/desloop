# Safeguarding policy

> **DRAFT FOR LAWYER AND CHILD-PROTECTION ADVISER REVIEW.** It describes what the software enforces. The people, the phone numbers and the reporting duties are yours to fill in.

## Principles
1. Children's safety comes before growth, features and revenue.
2. **A human always has the final say.** The AI adviser advises. It never closes a case, deletes anything, punishes anyone, or contacts a family.
3. Collect as little as possible. A case holds the fact and time of a concern, never the child's message.
4. Few people see identities, and every view is logged.

## Roles (set at `/staff` → Roster, by a platform admin)
| Role | Can | Cannot |
|---|---|---|
| **Moderator** | Review posts, reports, listings, agents; see low and medium cases; escalate to the lead; add notes | See who a case is about; see high or critical cases unless escalated; close a case |
| **Safeguarding lead** | See high and critical cases; see the subject and the parents' contact (logged); decide: close, or close and suspend; vet sellers, mentors, club leaders, investors and recruiters | Act without leaving a recorded decision |
| **Platform admin** | Appoint staff; counts as both roles | Delete themselves |
Staff must be **adult accounts**. Turn on two-step sign-in (Settings → Two-step sign-in), and set `STAFF_REQUIRE_MFA=true` to require it.

**Appointing real people.** The software cannot name your moderators or lead. Appoint at least: **one safeguarding lead and one deputy**, and **one or two moderators** before switching on Social, Clubs or Marketplace. Check their identity, take references, and (if your lawyer advises) police clearance before giving the role.

## How a case starts
- **Distress**: the AI mentor, AI Studio or a marketplace agent sees wording that suggests a child may be in distress. Repeat distress inside 24 hours adds to the same case.
- **Report**: a user reports a post. Three reports hide it. A high or critical assessment hides the post pending review.
- **Manual**: staff open a case.

## The AI adviser
`POST /safeguard/assess` in the AI service ("rules-v1"). It returns a risk level, reasons and suggested steps. Rules set a floor, and the model can only **raise** risk. Anything involving a minor is at least medium. If the AI service is down, a fail-safe floor is used. Its advice always ends: *"You decide. This is advice. Nothing here has been done for you."* A hosted model can be plugged in behind the same endpoint later without changing the rule that risk only goes up.

## What staff do
| Risk | Who | Aim |
|---|---|---|
| low | moderator | review the same day |
| medium | moderator, may escalate | within [24 hours] |
| high / critical | safeguarding lead | immediately [decide your hours and out-of-hours cover] |

For a child at risk of serious harm: **contact local child-protection services or the police first** [numbers to fill in], then record what you did in the case note. Tell the parent when it is safe to do so, unless that would put the child at risk.

## Records and review
Decisions, notes and views are in the audit log (kept 5 years, proposed). Review the case list with the lead monthly, and review the adviser's rules after every serious case.

## Before launch checklist
- [ ] Lead and deputy appointed and checked
- [ ] Moderators appointed and trained on `docs/MODERATOR-GUIDE.md`
- [ ] Emergency contacts filled in above
- [ ] Reporting duties confirmed by lawyer
- [ ] Two-step sign-in required for staff
- [ ] Practice case run from start to finish
