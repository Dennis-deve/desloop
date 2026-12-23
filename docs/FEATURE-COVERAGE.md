# Feature coverage against your planning documents

I read all 21 files in "DESLOOP ACADEMY MATERIALS" and checked each software requirement against this repo. Statuses: **Built**, **Partly** (built in a smaller form, said plainly), **Not built** (with the reason), **Not software** (business, legal or people work). Tested means an automated test exists. Everything was tested against stand-ins for AI providers and Paystack, so run a real test in your own account before launch.

## Read this first: choices only you can make
| Setting | Documents say | App default | Where |
|---|---|---|---|
| Teacher / referral commission | 20% (D10, D15, D16) | **10%** | `REFERRAL_PERCENT` |
| Marketplace fee | 15% (D01), 15 to 20% (D02, D10) | **10%** | `MARKET_FEE_PERCENT` |
| Plan prices | Starter $5, Professional $12, Premium $20, Family $15 / $25 (D10) | none, you set them | `BILLING_PLANS` |
| School price | $1,500 / $5,000 / $10,000+ (D10, D15) | billed by you by invoice | **Built**: admin issues numbered invoices from active learner counts at the price you enter (migration 018) |

## D01 / D02 Product and Build Prompt
| Requirement | Status | Where / note |
|---|---|---|
| 90% practical lessons that end in an action | Built | Every lesson has an activity; labs run in the browser |
| Age groups 7-12, 13-17, 18+ | Built | Age bands and adult accounts |
| Student, parent, teacher, school admin, platform admin | Built | Roles |
| Recruiters | Built | Recruiter role (verified by lead), `/talent` |
| Learn catalog and lessons with objectives, explanation, activity, assessment | Built | Content engine; lessons with quizzes |
| All nine tracks (coding, AI, robotics, games, cyber, cloud, data, design, entrepreneurship) | Built | Labs for each; depth of lessons is a content job for you |
| Video in lessons | **Not built** | Lessons are text, activity and quiz. The AI video factory is Phase 2 in your documents |
| AI Mentor (text) | Built | Mentor; hints offline |
| AI Mentor voice | Built, needs your servers | Device read-aloud and speak buttons always work. **Whisper (speech to text) and Coqui (text to speech)** are wired through the AI service and switch on when you set `WHISPER_URL` and `COQUI_URL`. Not tested against real Whisper/Coqui servers. Twi and other African-language voices depend on the voice models you install |
| Coding Coach, Project Builder, Career Advisor, Startup Coach, Parent Assistant | Built | Mentor modes, Careers, Startup studio, weekly report |
| Coding lab | Built, needs a runner | HTML, CSS, JavaScript and Python run on the device. **Java, C++, C, C#, Go, Rust, PHP, Ruby, Kotlin and TypeScript** run on a separate Judge0 sandbox (set `JUDGE0_URL`; module `server-languages`, off by default). Hard limits on time, memory, output and no network. Not tested against a real Judge0 |
| AI Lab, ML Lab, Network Lab, Cyber Range, Robotics, Game, Data, Design, Creator, Product, Startup, Mobile, IoT, Cloud, DevOps, Blockchain, XR, Simulation | Built | Teaching simulators. Real Arduino, MQTT, Docker, Kubernetes, Git and mobile builds are simulated, not real |
| Social: profiles, feed, communities | Built | Off by default. Age-separated, moderated, parent switches on |
| Social: private messaging, follow, rankings | **Not built on purpose** | Child safety. No private messages, no rankings of children |
| Teams and clubs | Built | Vetted adult leaders, 2 leaders per club, no DMs |
| Parent dashboard, weekly report, milestone alerts | Built | `/parent`, weekly report, in-app notifications |
| School module: classes, teachers, reports, analytics | Built | Plus at-risk flags and **multi-campus** |
| Competitions: weekly challenges | Built | Personal goals |
| Competitions: olympiads | Built (module `olympiads`, off by default) | Timed quiz contests per age division, server-scored, answers never sent early. A child sees their own score and a band ("Top quarter") only once 8+ people finish; no public child ranking. Adults can opt in to a named leaderboard |
| Competitions: prizes and scholarships | **Not built** | Needs your rules and prizes |
| Careers: portfolio, resume, interviews | Built | Careers |
| Recruitment portal / talent | Built | Opt-in adults only, off by default |
| Marketplace: templates, projects, assets | Built | Off by default, reviewed |
| Marketplace: AI agents | Built | Rule screen plus human review, adults only |
| Marketplace: courses, plugins | Partly | Listed as projects or templates; no special course or plugin type |
| Ventures and investor introductions | Built | Introductions only, no money handled |
| Gamification: XP, levels, streaks, badges | Built | Personal only |
| Leaderboards, rankings, trophies between children | **Not built on purpose** | Child safety |
| Certificates | Built | One per finished track, public verify page |
| Offline-first | Built | Local store, outbox, sync, packs, service worker |
| MFA | Built | TOTP and recovery codes; staff can be required |
| Encryption at rest | Partly | Tax IDs and account numbers are encrypted by the app. Database disk encryption is your host's setting |
| Audit logging | Built | Logins, payments, staff views, reveals |
| Content factory with founder approval | Built | Studio: draft, review, approve, publish |
| Events page with countdown, packages, registration, feedback (from biggodwin.com) | Built | Module `events`, off by default. Payment is manual, not through Paystack |

## D03 / D04 Day-one slice
Sign-up with child accounts, dashboard, course of lessons, AI tutor with caps, sandboxed editor, parent progress page, Paystack plans: **Built** (billing, daily caps).
Pilot success numbers (80% activity, 70% completion): **Partly**, the founder dashboard shows the counts.

## D05 Charter
Child protection, minimum data, encryption, role access, AI logging, human approval of content, tutor never gives assessment answers: **Partly**. A LangGraph graph with a safety guard, then mentor or coach. The "never give answers" and age rules are in the prompts and the answer length limit, with no separate validation step that checks the reply afterwards. Registration with the Data Protection Commission: **Not software** (you do this; see `docs/legal`). Governance, equity, board and the rest: **Not software**.

## D06 / D11 / D12 AI and offline blueprint
| Requirement | Status |
|---|---|
| One gateway, fallback chain, circuit breaker, per-student caps | Built |
| LangGraph with router | Built (guard, then mentor, coach, explain or playground) |
| Separate validation node that checks each reply for age, scope and answers | **Built**. `check_reply` runs after every model answer: blocks requests for personal details, contact details, secrecy, harmful content, whole-program dumps from the coach, and a broken explain format. A failing reply is swapped for a safe one and the reason is returned. Plain rules, not another model |
| Agents: Mentor, Coding Coach, Parent Assistant, Curriculum, Lesson, Project, Assessment | Built (Phase 1 set) |
| Safeguarding Adviser | Built (rules-v1, human final say) |
| Career Advisor, School Intelligence (at-risk), Quality Review | Partly. At-risk flags are rules, not an AI agent |
| Chief of Staff, Community Manager, Marketplace Assistant, Recruitment Matching, Video Production | **Built** (suggestions only; a person always decides). Strategic Advisor is not a separate agent |
| Ollama local fallback | Built (config) |
| pgvector memory / knowledge base | **Not built.** Tutor answers from the lesson content passed to it; no vector search |
| Student ID only to AI providers | Built |
| Offline sync rules, conflicts, packs, matrix | Built |
| Languages beyond English | **Not built** (Phase 2 in your documents) |
| Whisper, Coqui voice | **Built**, needs your servers (see above) |

## D08 Data
Domains, content, assessment, projects, social, payments, AI data: **Built** in migrations 001 to 009. Campuses: **Built**. Retention periods: **Automated** once `RETENTION_ENABLED=true`. Backups and recovery: **Partly** (scripts and settings in `DEPLOY.md`; test a restore). Data warehouse and BI tools (Power BI): **Not built**. Founder, school and parent dashboards: **Built** in the app. GDPR style data export and deletion: **Built**.

## D09 Environments
All 20 are present as practical labs. Where the document names real tools (Monaco, Judge0, Docker, Kali, Metasploit, Godot, Unity, Terraform, Solidity, Unity XR) the lab is a safe simulator or in-browser version, **not the real tool**. Said on the landing page as "Real tools".

## D10 / D13 / D14 Plans, roadmap, architecture
Plans, family plans, subscription access control, school onboarding: **Built**. School invoices: **Built.** Certification exams with fees: **Not built.** Recruitment placement fees: **Not built.** Sign-in with Google, Microsoft and Apple: **Built** (adults and parents only; each appears when you set its `OIDC_*` keys; tested with signed test tokens, not against the live providers). Email (Resend) and SMS (Africa's Talking): **Built** as a queue with retries, adults and parents only, one a day, off until keys are set. Push notifications: **Built** (web push, needs VAPID keys). Flutter mobile app: **Not built** (installable web app instead). Elasticsearch: **Not built**. Mobile money and cards: **Built** through Paystack. Kubernetes manifests, load balancing, HA: **Written, never run** on a real cluster.

## Not software
Company registration, hiring, equity, NDAs, school sales, pilots, funding, marketing, telecom partnership, security classification of internal documents, 180-day plan: **Not software.**


## Added in the latest round

| Item | Status | Notes |
|---|---|---|
| Course path rules | Built | Kids follow the fixed order; adults choose their order, one at a time; first course free; later courses need a plan. Enforced by the server, including offline sync |
| Month-long course parts | Your content | The rules support them; only `web-start` has lessons (3). Writing the rest is your job in the Content studio |
| Notifications (in app and phone) | Built | 3 friendly messages a day at most by default (streak, build, progress, comeback, plan), quiet hours, parent controls for children. Offline phones receive them when they reconnect (push service holds for 24 h). An on-device reminder works on installed Android Chrome |
| Video lessons | Built | A lesson step type; YouTube, Vimeo or https .mp4/.webm only; always with a transcript that is shown offline |
| Languages | Partly | English complete; French and Twi (beta) for the main screens only. Twi and French wording needs a native speaker's review. Lesson content is English only |
| Light theme | Built | Light / Dark / Auto switch in the header; Showcase look separate |
| Tools and integrations hub | Built (module `integrations`, off by default) | Curated, age-filtered links: VS Code for the web, GitHub, Codespaces, Replit, MakeCode, Scratch, Godot, Unity, Roblox, Colab, Jupyter, Hugging Face, Kaggle, Teachable Machine, micro:bit, Tinkercad, Wokwi, ROS, picoCTF, CyberChef, TryHackMe, Hack The Box, OverTheWire. 7-12 sees only child-safe tools; security practice sites 13+ or adult only. These are links to other companies, not embedded environments |
| Save to GitHub | Built | Creates a repo on the learner's own account with their own token (13+). Token never stored |
| Security hardening | Built | See `docs/SECURITY.md` |
| Download arrow | Built | A floating arrow chosen for the device: Android, Windows, Mac and Linux with Chrome/Edge get the browser's one-click install; iPhone/iPad get the two Add to Home Screen taps (Apple allows no button for this); a real installer file is offered instead when you set `NEXT_PUBLIC_DOWNLOAD_<OS>_URL`. It leaves once installed or downloaded. Firefox and desktop Safari offer no install prompt, so no arrow shows there |
| Connections check | Built | Staff → Connections lists each outside service (Judge0, AI/voice, email, SMS, Google, Microsoft, Apple, push) with a live Test button. Olympiads, Tools and the code runner are now on by default (the runner says plainly it is not set up until `JUDGE0_URL` is set) |
| Self-hosted runner and voice servers | Written, never run | `docker-compose.services.yml` starts Judge0, Whisper and Coqui. Docker was unavailable in the build sandbox, so try it on a staging server |
| AI lesson knowledge (retrieval) | Built | Mentor and coach search the approved lesson text and cite lesson titles. Keyword search; embeddings are a later upgrade |
| AI test set | Built | 36 starter cases and a runner (`services/ai/evals`). Needs your model keys to score a real model; the safety cases run without one. See `docs/AI-BUILD-GUIDE.md` |
| Own fine-tuned model, offline on-device AI, local-language voice models | Not built | Need your data, legal sign-off and servers. See the build guide |
| Cheap-then-strong AI routing | Built, off by default | `AI_ROUTING=cheap-first` |
| Approved AI answers | Built | Staff → AI answers |
| Public guides for search | Built | `/guides` (4 guides) |

## Practicals and projects
Built: `practical` lesson step, tool deep links and how-to guides for all 24 tools, project submission with GitHub/Scratch/Hugging Face checks, parent notifications and view, public showcase pages. See `docs/PROJECTS.md`.

## Course builder
Built: prompt integrator, planner/author/reviewer agents, course plans, per-lesson and background generation as drafts, practical mentor feedback. See `docs/COURSE-BUILDER.md`.

## First week and staging
Built: first-week checklist card with a 30-second tour (`/notify/first-week`), a matching gentle nudge, a separate model for the Course builder (`AI_STUDIO_*`), `scripts/smoke.mjs` and `docs/STAGING-CHECKLIST.md`.

## Founder tools and data clean-up
Built: Chief of Staff brief (`POST /insights/brief`; counts only go to the AI; numbers not in the data are flagged), and a data clean-up job (preview, daily run, off by default, `RETENTION_ENABLED`, audit trail) that applies the approved periods: audit logs 5 years, short-lived technical data removed. Learner, financial and safeguarding records are not deleted automatically.


## Staff assistants, invoices and exports
Built: `POST /assist/*` suggestions for moderators (community posts, marketplace listings), seller listing help, recruiter shortlists (only learners who chose to be visible; the AI sees headline and skills only), and video-lesson scripts (script only, no video is rendered). School invoices (`/admin/invoices`, printable) and aggregated CSV/JSON data exports (`/admin/exports`, totals only, every export audited).
Certification exams with fees: **Built** (migration 019). An admin creates an exam from a course's quiz questions, with a fee and pass mark. Learners must finish the course; an adult learner pays for themselves or a parent pays for a child (Paystack, confirmed by amount, or free). One paid entry is one sitting: the server picks the questions, never sends the answers, enforces the time limit and grades. A pass issues a certificate that works with `/verify/<code>`. Not tested against real Paystack.