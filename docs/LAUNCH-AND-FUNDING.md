# Going live, funding and the founding team

This is a plan and a checklist, not legal or financial advice. Ghana company, securities and tax rules are strict. Pay a Ghanaian corporate lawyer and an accountant for the steps marked ⚖️ before anything is signed or any money changes hands.

## 1. First, the Claude / ChatGPT question

A Claude or ChatGPT **subscription** (Pro, Plus, Max) is for a person chatting in their app. It does **not** include API access, and your platform cannot use it to answer learners. For the app, the AI needs an **API key**, paid per use. The API and the subscription are billed separately.

What to do:
- **Now (free):** keep Groq with `openai/gpt-oss-120b` as set up earlier (`AI_PRIMARY_*` in Render).
- **At launch:** open an account on the Anthropic Console (Claude API) or OpenAI Platform, add a small credit, put the key in `AI_PRIMARY_API_KEY` and change `AI_PRIMARY_BASE_URL` and `AI_PRIMARY_MODEL`. Set a monthly spending limit in the provider's dashboard on day one.
- **Cost:** it grows with the number of mentor chats and course builds. Measure it in the first two weeks of the pilot (tokens per active learner per day), then price the plans from the real number.
- A subscription is still useful for **you**: to run Claude Code or the chat app while building.

## 2. Go-live checklist

**Money and company** ⚖️
- [ ] Register the company with the Registrar General (a private company limited by shares, under the Companies Act, 2019, Act 992). Destech Solutions needs to be a registered company before it takes investment or issues shares.
- [ ] Register with the Ghana Revenue Authority for tax (TIN, VAT if you pass the threshold) and open a company bank account.
- [ ] Register with the Data Protection Commission (you said you will do this). Put the number in `NEXT_PUBLIC_LEGAL_DPC_NUMBER`.
- [ ] Set the other legal variables on the web service: `NEXT_PUBLIC_LEGAL_OPERATOR`, `NEXT_PUBLIC_LEGAL_REGISTRATION`, `NEXT_PUBLIC_LEGAL_EMAIL`. The footer shows them automatically.
- [ ] If foreign investors will hold shares, ask the lawyer about registration with the Ghana Investment Promotion Centre (GIPC Act, 2013, Act 865).

**Technology**
- [ ] Merge the open pull requests (#39, #43, #44, #45, #46 and this one), then redeploy.
- [ ] Render: move `desloop-api`, `desloop-web`, `desloop-ai` off the free plan (free services sleep after 15 minutes, which feels broken to a new visitor). Keep Neon on a paid plan before real data arrives, and turn on its backups.
- [ ] Revoke the Groq key that was pasted in chat and make a new one.
- [ ] Set `ARKESEL_API_KEY`, `ARKESEL_SENDER`, Paystack **live** keys, `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, `AI_SERVICE_KEY` (only in Render, never in Git).
- [ ] Buy a domain (for example desloop.com or a .com.gh) and point it at `desloop-web`. Then regenerate the flyers with the new address (section 7).
- [ ] Promote your own account to admin in Neon (the SQL is in the earlier hand-over notes), sign in, and check the Waitlist panel.
- [ ] Review every AI-written course against the real syllabus before switching it on. Switch on **one or two** courses for launch, not all of them.
- [ ] Test on two cheap Android phones, on mobile data.
- [ ] Add a line to the privacy policy about the waitlist and applications: what is kept (name, email, answers), why, and for how long. ⚖️

**Launch week**
- [ ] Email everyone on the waitlist (export from the admin panel; send in small batches from a proper email service, not by pasting everybody into the To box).
- [ ] Have one person watching the platform and the support email for the first week.

## 3. The company, and who owns what ⚖️

You are the founder and CEO. People who fund the project and people who join the team will own **shares in the company** (Destech Solutions), not "a percentage of the app". Everything below is the common way it is done; your lawyer sets the real terms.

**Founder shares.** Founders usually take the largest part and keep a clear majority until a larger round. Decide the split with your lawyer and **write it down before anyone joins.**

**A pool for the team.** Set aside a block of shares (many startups use something like 10% to 20% in total) for the early team and future hires. The three new team members each get a slice of this pool, not of your own shares. Their size depends on the role, the hours and the time they join. The more important the early risk, the larger the slice.

**Vesting.** Nobody should receive shares in full on day one. The standard is: shares are earned over **four years**, with a **one-year "cliff"** (nothing is earned if the person leaves in the first year, then a quarter arrives at once, then a little each month). If a team member leaves early, the unearned shares return to the pool. This protects the company and is fair to people who stay.

**Written agreements.** Each team member signs (a) a share or option agreement with the vesting terms, (b) an agreement that everything they make for desloop belongs to the company, (c) a confidentiality agreement, (d) a clear role description. All shareholders should sign a **shareholders' agreement** covering votes, who can sell, what happens if someone leaves, and how new shares are issued.

**Cap table.** Keep one spreadsheet that always shows who owns what. A simple illustrative example (not a recommendation):

| Holder | Shares | Share of company |
|---|---|---|
| Founder (Dennis) | to be set | to be set |
| Team pool (three people, vesting) | to be set | to be set |
| Investors (after the round) | to be set | to be set |

## 4. How to raise the funding

**The rule that changes how you advertise.** A private company in Ghana generally may **not invite the public** to buy its shares, and advertising an offer by electronic communication can count as inviting the public. Only a public company, with a registered prospectus, may do that. This is why the flyers and pages in this project **ask people to get in touch and talk**, and never say "buy shares". Please do not post "invest now, get X%" on social media or flyers. Ask your lawyer to approve any investor wording first.

**Routes that are allowed (check each with your lawyer).**
1. **Private, one-to-one conversations** with people you or your network know: angel investors, business owners, diaspora professionals, school and church leaders. You send a private pitch to a named person; they do not see a public advertisement.
2. **Venture and angel networks.** Ghana has a venture capital association (GVCA) and several angel networks and accelerators. Apply to programmes that fit an education and technology startup.
3. **Grants and education funds.** Foundations, development organisations and technology companies fund education and skills projects, often without taking shares. Search for programmes on youth skills, digital education and African edtech; each has its own rules and deadlines.
4. **A convertible instrument.** Early on, many startups raise money with a convertible note or similar, which turns into shares at the next round, so you do not have to fix a company value too early. It is quicker and cheaper to document. Ask the lawyer whether it suits you.
5. **Licensed equity crowdfunding.** Ghana's SEC issued guidelines for investment crowdfunding in 2024. They work through a **licensed platform**, with an offer document filed through it, and have eligibility conditions. It is a route to ask about, but not one you can run yourself from the app.

**What to prepare before you talk to an investor.**
- A one-page summary and a short deck: problem, product (the live site), who it is for, how it earns (plans, schools, referral), the team, the ask.
- **How much and for what.** Build a "use of funds" table from real quotes, for 12 to 18 months: servers and AI costs, a lawyer and accountant, marketing, a small team, devices for pilots. Never ask for a round number that you cannot explain line by line.
- Proof: the waitlist count, pilot schools, learners finishing the first course, a short demo video (the new video maker can help).
- A data room: company documents, cap table, the privacy and terms, product screenshots, the test results, the security notes.
- A clear **offer**: how much you want to raise, the kind of instrument, and what the money is for. Do not guess the company's value; let your lawyer and an advisor help set it, and expect to negotiate.

**Be honest and careful.** Do not promise returns. Say clearly that investing in an early company can lose all the money. Many early companies take months to raise; plan to live and build without relying on it.

## 5. Recruiting the three team members

**Who.** Three people, each with a clear job: (1) business development and partnerships, (2) schools and community sales, (3) promotion and marketing. A fourth role (operations and support) can come later.

**How to find them.**
- Post the flyer (`docs/launch/flyers/flyer-2-join-the-team.png`) in universities, tech hubs, church and youth groups, and WhatsApp groups of teachers and graduates.
- Share the link `/join-team`. Everyone who applies lands in the admin **Waitlist and applications** panel under "Team applicants".
- Ask your network for introductions. The best early hires usually come that way.

**How to choose.**
1. Read each application. Move good ones to **contacted**.
2. A 30-minute call. Ask: why this, what have you sold or built before, how many hours, what do you expect in return. Move to **interview**.
3. A **paid or short trial task** (two weeks): for example "list 20 schools, say who you would speak to and what you would say" or "plan a one-month launch for one town". Judge the result, not the talk.
4. Reference check (two people).
5. Offer in writing with the vesting terms (section 3). Move to **accepted**, and only then sign.
6. Say a polite no, quickly, to the others. Move to **declined**.

Choose people who can sell and follow through, who are honest about their time, and whose values fit a product used by children.

## 6. Running the waitlist

Admin → **📋 Waitlist and applications**:
- Filter by group (parents, learners, teachers, schools, team, investors, promoters), stage and search.
- Stages: **new → contacted → interview → accepted → invited → declined → archived**. For launch-list people, "invited" means you sent them the invitation.
- Open a person to read their message, add private notes and send an email.
- **Download as spreadsheet** gives a CSV. Treat it as private: it holds personal data. Delete it from your computer when done.
- The public pages are `/waitlist` (people who want to use desloop), `/join-team` (team applicants) and `/invest` (partners, investors, promoters). They collect consent, catch robots and show no one else's data.
- People can ask for their details to be deleted. Do so promptly (the admin panel does not yet have a delete button; ask for one when you need it, or delete the row in Neon).

## 7. The flyers

Three A4 flyers in `docs/launch/flyers/` (PNG images to share or print, HTML to edit):
1. **Waitlist**: for parents, adults, schools.
2. **Join the team**: the call for the three founding members.
3. **Partners and promoters**: for teachers, communities and organisations. It says it is not an offer of shares.

Each has a QR code to the live page. When you get your own domain: `pip install qrcode`, then `python3 docs/launch/flyers/build.py https://your-domain.com` rebuilds all three. Print on A4 or as A5 (two to a page). Put your WhatsApp number or email on the printed copy before you print.

## 8. An eight-week plan

| Week | Do |
|---|---|
| 1 | Register the company, open the bank account, hire the lawyer, finish the checklist in section 2. Put the waitlist live. |
| 2 | Post the flyers and links. Start private conversations with 20 possible investors or partners. |
| 3 | Pilot with two or three families and one school. Measure AI cost per learner. |
| 4 | Interview team applicants; trial tasks begin. |
| 5 | Fix what the pilot showed. Choose the team. Sign agreements. |
| 6 | Prepare the data room and deck with real pilot numbers. |
| 7 | Soft launch to the first 100 on the waitlist. |
| 8 | Open to the full list. Review costs, learners and the funding talks. |

The questions and message templates for the Google Form and for emails are in `docs/launch/RECRUITING-FORM-AND-MESSAGES.md`.
