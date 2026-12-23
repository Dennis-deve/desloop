# Putting desloop Academy online

## 1. GitHub
```bash
cd desloop
git init -b main
git add .
git commit -m "desloop Academy: milestones 0 to 2"
git remote add origin https://github.com/<you>/desloop-academy.git
git push -u origin main
```
`.gitignore` already keeps secrets (`.env`), `node_modules` and build output out of Git. Keep the repository **private** until a lawyer has reviewed the Corporate Charter and you have decided what is public.
The included CI (`.github/workflows/ci.yml`) runs the tests on every push.

## 2. One-server hosting (simplest)
You need a small Linux server (2 GB RAM is enough to start) with Docker, and two domain names pointing at it: one for the app and one for the API.
```bash
cp .env.example .env     # set APP_DOMAIN, API_DOMAIN, POSTGRES_PASSWORD, JWT_SECRET (32+ random characters), AI_SERVICE_KEY
docker compose -f docker-compose.prod.yml up -d --build
```
Caddy fetches HTTPS certificates by itself. The API creates its tables on first start (`AUTO_MIGRATE`). Check `https://<API_DOMAIN>/health`.

Make a random secret with: `openssl rand -base64 48`.

## 3. Before real learners use it
- Back up the Postgres volume daily (`pg_dump`) and test restoring it.
- Register with the Ghana Data Protection Commission and have a lawyer review the privacy notice and parent consent flow.
- Set at least one AI provider in `.env` (`AI_PRIMARY_*`, ideally also `AI_SECONDARY_*` and a local model) so the mentor gives real answers. Without one, learners get pre-written hints. Spend a few minutes asking it real questions as a child would, and have a teacher review the safety list in `services/ai/app/agents.py`.
- Everything in `docker-compose.prod.yml` is untested in the build environment. Try it on a staging server first.

## Railway
Railway runs the same Docker images. You create **four things** in one Railway project: a Postgres database and three services (api, web, ai), all from this GitHub repository.

1. **New project > Deploy from GitHub repo**, pick this repository. Rename the service it creates to `api`.
2. In `api` > Settings, set **Config file path** to `/apps/api/railway.json`. Leave **Root directory** empty (the images build from the repository root).
3. **New > Database > PostgreSQL.** Name it `Postgres`.
4. **New > GitHub Repo** (same repository) twice more, naming them `web` and `ai`, with config file paths `/apps/web/railway.json` and `/services/ai/railway.json`.
5. Set variables (Railway lets you reference other services with `${{ }}`):

| Service | Variable | Value |
|---|---|---|
| api | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| api | `JWT_SECRET` | a random string of 32+ characters (`openssl rand -base64 48`) |
| api | `CORS_ORIGINS` | `https://${{web.RAILWAY_PUBLIC_DOMAIN}}` (add your own domain later, comma separated) |
| api | `AUTO_MIGRATE` | `true` |
| api | `TRUST_PROXY` | `1` |
| api | `PAYSTACK_SECRET_KEY` | your Paystack key (test key first; leave out to keep payments off) |
| api | `BILLING_CALLBACK_URL` | `https://${{web.RAILWAY_PUBLIC_DOMAIN}}/billing/return` |
| api | `BILLING_PLANS` | your plans as JSON, see `.env.example` |
| api | `AI_SERVICE_URL` | `http://${{ai.RAILWAY_PRIVATE_DOMAIN}}:8000` |
| api | `AI_SERVICE_KEY` | a random string (same value as on `ai`) |
| ai | `PORT` | `8000` |
| ai | `AI_HOST` | `::` (Railway's private network is IPv6) |
| ai | `AI_SERVICE_KEY` | the same random string |
| ai | `AI_PRIMARY_BASE_URL`, `AI_PRIMARY_MODEL`, `AI_PRIMARY_API_KEY` | your model provider (optional at first) |
| web | `NEXT_PUBLIC_API_URL` | `https://${{api.RAILWAY_PUBLIC_DOMAIN}}` |

6. In `api` and `web` > Settings > Networking, click **Generate Domain** (or add your own). The `ai` service stays private: do not give it a public domain.
7. Deploy `api` first, then `ai`, then `web`. Check `https://<api domain>/health`.

Notes:
- `NEXT_PUBLIC_API_URL` is fixed into the web app at build time, so redeploy `web` after you change it.
- The `ai` question queue and daily limits live in memory, so run one `ai` replica.
- Use Railway's Postgres backups, and test restoring one before real learners arrive.
- The Railway files were not tested on Railway from the build environment. Check the first deploy's build logs, and the web app offline check described under Netlify.

## Content studio (adding lessons)
1. Register a normal account in the app (parent role is fine) with your email.
2. Promote it once: `DATABASE_URL=... npm run make-admin -w @desloop/api -- you@example.com`. On a server or Railway shell, use `node apps/api/dist/db/make-admin-cli.js you@example.com` with `DATABASE_URL` set.
3. Sign out and in again. You now see the **Content studio**. Draft with AI (needs `AI_SERVICE_URL` on the API and a model on the AI service), review, submit, approve. Learners get the lesson next time they are online.
4. If no AI model is configured, drafting says so and nothing is invented. You can still create lessons by hand through the studio API.

## Platform branches (switching features on and off)
The studio (platform admin) has a **Platform branches** panel listing every product and lab from the desloop plans. Built branches have an On/Off switch. Switching one off hides it in the app within about 15 seconds and makes its server endpoints answer 404. Branches that are not built yet are listed with their planned phase and cannot be switched on. "Learn" and "Parents" are always on. The payment webhook keeps working even if Billing is switched off, so a payment that already happened is never lost.
Built today (32, all of them): Learn, Code Studio, AI Mentor, XP and badges, Parents, Schools, Billing, **Web Builder, AI Studio** (phase 2), **Game Studio, Robotics Lab, Data Lab, ML Lab, Weekly challenges, Network Lab, Design Studio** (phase 3). Careers, Creator Studio, **Cyber Range, IoT, Mobile, Cloud, DevOps, Product, Startup, Blockchain, XR and Simulation labs** (phases 3 to 5) are also built. Also built: **Social, Marketplace and Ventures** (they start switched off; see below).

The new studios: Web Builder and Game Studio run learners' HTML/CSS/JS only inside a sandboxed iframe (no access to the app, the account or storage) and save as ordinary synced projects, so they work offline. AI Studio lets a learner write instructions for a helper and chat with it; the AI service applies the same safety guard to the instructions and the messages, and the learner's username is never sent (only an opaque reference). Robotics Lab is a block-based simulator (nothing typed is ever run as code); level progress is kept per device. **Creator Studio** (phase 4) is for writing: stories, video scripts, social posts and business announcements, each with guiding questions, a checklist, a word count and reading level, read-aloud (the device's own speech) and a text download. It is saved and synced like any project. **Careers** (phase 4) is a CV and portfolio builder with privacy warnings (it flags emails, phone numbers and home addresses) plus interview practice. It is shown only to 13 to 17 learners and keeps everything on the device; downloads are escaped HTML. Internships and employer matching are deliberately not built: they need safeguarding review. Adult learner accounts do not exist yet, so Careers is not offered to adults. Design Studio makes posters, logos and cards from shapes, words and stickers (words are always drawn as text, never as markup; damaged files are sanitised on load) and exports PNG or SVG. Network Lab lets a learner lay cables between devices and send a packet along the shortest route, with challenges about backup roads and single points of failure (the same idea behind this platform's own load balancing). ML Lab teaches a nearest-neighbours model from the learner's own examples, fully on the device. Weekly challenges are personal goals worked out from the learner's own activity (Monday to Sunday, UTC); there is deliberately no ranking of children, and public or team contests need the Social child-safety design first. Data Lab runs fully in the browser on made-up practice data or pasted CSV (max 200 rows, 10 columns). To add a branch later, build it, then set `built: true` for it in `apps/api/src/modules/registry.ts` and guard its routes with `@RequiresModule('its-key')`.

## High availability (keeping the platform up)
What is in the code:
- **Many interchangeable copies.** The API keeps no state in memory that matters (sign-in tokens, sync and payments live in Postgres), so you can run 3 or 30 copies. Migrations take a database lock, so copies can start together.
- **Load shedding.** Each copy counts requests in progress and measures event-loop delay. Under *pressure* it refuses the least important work first (AI mentor answers, studio drafting, heavy dashboards) with `503` and a `Retry-After`. Under *overload* it also refuses normal work. It never refuses health checks, the Paystack webhook or token refresh. The app already has a fallback for each shed feature (built-in hints, saved lessons) and the sync engine retries later.
- **Readiness and draining.** `/health/ready` answers 503 while a copy is draining (on SIGTERM) or has lost its database. Overload deliberately does not fail readiness, so a traffic spike can never make every copy leave the load balancer at once.
- **Graceful shutdown.** On SIGTERM a copy stops being ready, waits `DRAIN_MS`, finishes requests in progress, closes the database pool and exits 0.
- **Timeouts.** Database statement and connect timeouts, request and keep-alive timeouts above a load balancer's idle timeout.
- **Client retries.** The web app retries reads on 502/503/504 with backoff that honours `Retry-After`. Writes are not repeated blindly. The offline outbox is idempotent, so sync is safe to retry.
- **Offline-first is the last line of defence.** Even with every server down, saved lessons, the Python lab and the AI hint fallback keep working on the device.

What is in the deployment files:
- `docker-compose.prod.yml`: 3 API copies, 2 web copies, 2 AI copies, Caddy as the load balancer (least-connections, active health checks every 5 s, automatic retry on another copy, a friendly page if all are down) and a nightly database backup. One server, so a server failure is still an outage: use the Kubernetes files or two servers for that.
- `deploy/k8s/`: Deployments with rolling updates that never drop below capacity, readiness, liveness and startup probes, a PodDisruptionBudget, a CPU autoscaler (3 to 12 API copies), topology spread across machines, a network policy so only the API can reach the AI service, and an ingress with retries.
- `deploy/drill/ha-drill.mjs`: starts three API copies behind a small stand-in balancer, sends steady traffic, then stops one politely, crashes another and restarts the first. Run it after any change to startup or shutdown code.

What you still need to arrange (the code cannot do these for you):
1. **A highly available database.** Use managed Postgres with automatic failover and point-in-time recovery (Azure Database for PostgreSQL, AWS RDS Multi-AZ, Neon, Supabase and similar). The compose file's single Postgres is a single point of failure.
2. **Copies in more than one place.** Spread over at least two machines or availability zones. For regional outages, run a second region and put DNS failover or a global load balancer in front.
3. **A CDN for the web app.** Netlify already serves the web app from a CDN. Keep the API behind a CDN or WAF (Cloudflare and similar) for DDoS protection and TLS.
4. **Shared rate limiting.** Rate limits are counted per copy, so with 3 copies each user effectively gets 3 times the limit. For strict limits, add Redis storage to the throttler.
5. **Monitoring and alerts.** Watch `/health/ready`, the 503 rate, and `shed` in the readiness output. Alert before users notice.
6. **Backups you have restored once.** A backup you have never restored is a hope, not a backup.

## Payments (Paystack)
Parents pay on Paystack's own page with mobile money or card. desloop never handles card or wallet details.

1. **Paystack dashboard > Settings > API Keys & Webhooks.** Copy the **test** secret key into `PAYSTACK_SECRET_KEY`.
2. In the same place, set the **Webhook URL** to `https://<your API domain>/billing/webhook`. Paystack uses it to tell desloop a payment succeeded, even if the parent closes their browser.
3. Set `BILLING_CALLBACK_URL` to `https://<your web app domain>/billing/return` and `BILLING_PLANS` to your real plans (prices are in pesewas: 3000 = GHS 30.00). The example in `.env.example` is only an example.
4. Make sure your Paystack account is set up for **GHS** and has **Mobile Money** switched on under Settings > Payment channels. Paystack only shows the channels your account has enabled.
5. Try the whole flow with test keys (Paystack's dashboard lists test mobile money numbers and cards). Check: pay, get sent back to the app, see the plan active. Then switch to the live key.

How it stays safe: the price always comes from the server, a payment only counts after Paystack confirms the right amount and currency, the webhook is checked with Paystack's signature, and a repeated webhook does nothing the second time.

What it does not do yet: the plan does not lock any features (everything stays open, as decided for the first release); renewals are paid by hand each period, not automatically; refunds, receipts by email and discount codes are not built. Refunds are done in the Paystack dashboard and do not shorten the plan.

## Netlify (web app and download page)
This repository holds two separate Netlify sites. Create each with **Add new site > Import an existing project > GitHub**, pick this repository, and set the **Base directory**:

| Site | Base directory | Settings come from |
|---|---|---|
| desloop web app | `apps/web` | `apps/web/netlify.toml` |
| Installer download page | `sites/download` | `sites/download/netlify.toml` |

**Web app**
1. Add the environment variable `NEXT_PUBLIC_API_URL` (Site configuration > Environment variables) set to your API address, for example `https://api.example.com`. It is fixed into the app when Netlify builds, so redeploy after changing it.
2. Netlify only hosts the web app. The API, Postgres and AI service still need a server: use `docker-compose.prod.yml` on a VPS (you can leave out the `web` and `caddy` services if you want Netlify to serve the app, but the API then needs its own HTTPS address).
3. On the API, set `CORS_ORIGINS` to your Netlify address (and your own domain, comma separated) or the browser will refuse to talk to it.
4. If you use a custom domain, set it in Netlify and add it to `CORS_ORIGINS` too.

**Download page**
1. Upload the installer to your R2 bucket with public access (custom domain recommended).
2. Edit `sites/download/site.json`: `productName`, `version`, `fileName`, `downloadUrl` (the R2 link), and optionally `sizeMB` and `sha256`. See `sites/download/README.md`.
3. Push to GitHub. Netlify rebuilds in under a minute. Until `downloadUrl` is filled in, the page says "Download coming soon".

Neither Netlify site was deployed from the build environment, so after the first deploy: open the web app, sign in, switch the browser to offline and reload; and open the download link in a private window.

## Other hosts
The three Dockerfiles (`apps/api`, `apps/web`, `services/ai`) work on any container host. Build all three images from the repository root (`-f <dir>/Dockerfile .`). The web image needs `NEXT_PUBLIC_API_URL` at build time, because Next.js fixes it into the page code.


## Adult learners
Adults can sign up themselves from the landing page: choose "Adult learner (18 or older)" and tick the confirmation (the server refuses the sign-up without it). This creates a student account with age band `adult`, the email doubling as the username, no parent, and no school needed (migration `006_adults.sql`). Everything that adapts to age uses the band:
- The AI mentor, coach and "why this matters" explanations switch to adult prompts (practical, linked to work and business); the same self-harm safety check still runs first.
- The layout is calmer (no mascot, no bouncing), and the Careers builder allows contact details and adds an Experience section, instead of the privacy warnings shown to 13 to 17 year olds.
- Data Lab adds business practice data (a monthly budget and a week of shop sales), and Creator Studio adds business announcements.
Honest limits: the 18+ check is a self-declaration (no ID check), adult billing plans do not exist yet (nothing is locked behind a plan today), and adults cannot join a school class on their own.

## Brand
The name is written "desloop" (lowercase) everywhere. The logo files are in `apps/web/public/brand/` (transparent wordmarks for dark and light screens) and the app icons (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `favicon.png`) come from the supplied app icon. The look is dark-first navy with the logo's cyan, violet, pink and orange, and follows the light setting of the device. The landing page follows the structure of the design reference: "The desloop loop" in five steps, age-band cards, labs marked Live now or In development, a code panel showing a lesson working offline, and an offline table. Prices are not shown because plans are not final.


## Cyber Range and the later labs
**Age rules for the Cyber Range** (enforced in the app by the learner's age band; there is no server content to protect because every exercise runs on the device):
- 7 to 12, "Cyber safety": password strength and spotting scam messages. Safety habits only.
- 13 to 17, "Cyber defence": adds Caesar ciphers (and why they are weak) and reading a server log to find an attacker. An ethics promise must be accepted first.
- 18 and over: adds secure-code review (SQL injection, password storage, cross-site scripting). Same promise.
- Nobody gets scanners, exploit code or any way to reach a real system. All data is made up, and nothing uses the network. Supervised team exercises are deliberately not built.

Age rule for the other labs: Mobile Studio, XR Studio and Simulation Lab are open to everyone. IoT, Cloud, DevOps, Blockchain, Startup and Product studios start at 13. As with the Cyber Range, the rule is applied in the interface from the age band; the exercises themselves are harmless simulations.

What each is, honestly: IoT, Cloud, DevOps and Simulation are simulators (no real MQTT, cloud, Git or CI yet). Blockchain Lab teaches hashing and tamper detection with real SHA-256 and has no money, coins or wallets, by design. Startup, Product and Mobile studios save a document on the device that syncs like any project. XR Studio is a software 3D renderer (no headset support). Scenes in XR, and settings in the IoT, Cloud and Simulation labs, are not saved.

## Social, Marketplace and Ventures (start switched off)
These are the branches where people meet or money moves, so they are **off until an admin switches them on** (Content studio, Platform branches). The rules are enforced by the API, not the screen. The design reasoning is in `docs/SAFETY-DESIGNS.md`.

**Social.** Six fixed communities, two per age band (7-12, 13-17, adult). No direct messages and no user-made groups. A child or teen can only take part after a parent switches it on for them; a parent can switch it off again at any time and sees a weekly post count. Ages 7 to 12 post from a fixed list of friendly phrases. Teens write free text that is screened (email, links, phone numbers, usernames, other apps are refused; worrying words get a caring message to talk to a trusted adult and are never stored) and then **wait for a platform admin to approve**. Adults post straight away. Anyone can report; three reports hide a post until a moderator looks. Only a first name and a picked avatar are ever shown. Another band's space answers 404.

**Marketplace.** Adults only: children and teens cannot browse, buy or sell. A seller applies with a legal name and confirms they are 18+, and a platform admin verifies them (check identity yourself before approving). Listings go through a small automatic screen (scripts from other sites, cookie or token access, system commands, eval, email addresses) and then a human review. Every listing has one of four licences in plain words. Free items are given straight away. Paid items go through Paystack and are released only after the server confirms the amount (the same confirm-twice approach as subscriptions; references start with `mk_`). The platform fee is 10% (`MARKET_FEE_PERCENT` in `apps/api/src/grow/market.ts`) and is recorded on each sale. **Payouts use Paystack split payments.** A verified seller adds a bank and account number; these go straight to Paystack, which returns a subaccount code. desloop stores only that code and the last four digits for display, never the account number. On each paid sale Paystack sends desloop's flat fee to desloop and the rest to the seller, who also bears Paystack's own processing fee. Paid listings are not allowed until the seller has set up payouts. Check this against your Paystack account (subaccounts and split payments must be enabled, and fee bearer rules confirmed with Paystack) before taking real money.

**Ventures.** Adults only. A readiness checklist, a venture profile and introductions to mentors a platform admin has vetted (mentors state their conflicts of interest). A founder can ask a mentor for an introduction; the mentor sees only the founder's first name, venture name and message. The founder's email is shared only if the founder ticked that box **and** the mentor accepted. There is no way to offer, sell or arrange shares or investment.

**Before switching these on:** have a lawyer and a child-safeguarding adviser review them, decide who your moderators are and how fast they must respond, write the community rules and safety page, and register the processing with the Data Protection Commission. A word list is a first filter, not a substitute for a person.


## Pages (routes)
The app is now separate pages, not one screen: `/` (front page), `/signin`, `/signup` (also `/signup?ref=CODE`), `/learn` and `/learn/<lab>` (every lab has its own address, for example `/learn/coding`, `/learn/lesson/<id>`), `/parent`, `/teacher`, `/school`, `/admin`, `/market`, `/ventures`, `/refer`, `/plan`, and public pages `/safety`, `/community-rules` and `/referral-terms`, `/privacy`, `/terms`, plus `/staff`, `/settings`, `/clubs`, `/agents`, `/investors`, `/talent`, `/certificates`, `/notifications` and `/verify/<code>`. Someone signed in who opens `/` goes to their own home; the wrong kind of account is sent back to its own home; signed-out visitors go to `/signin`. The service worker also caches `/signin` and `/learn` so lessons open offline.

## Earn by sharing (referral program)
Any adult (parent, teacher, school administrator or adult learner) can open **Earn by sharing**, accept the terms and get a link `/signup?ref=CODE`. It is a module (`referrals`) and **starts switched off**.
- **One level only.** A referrer earns only on people they invited themselves, never on those people's invitees. Children cannot take part.
- **Amount.** `REFERRAL_PERCENT` (default 10) of each payment, for the first `REFERRAL_MONTHS` (default 12) payments of each invited person. Only Paystack-confirmed subscription payments count, once per payment, so a replayed webhook cannot pay twice. Marketplace sales and free accounts earn nothing.
- **Refund hold.** `REFERRAL_HOLD_DAYS` (default 30) before it is payable.
- **Payout.** `REFERRAL_MIN_PAYOUT_MINOR` (default 5000 = GHS 50). The admin's Review queue lists who is owed; you pay them by mobile money or bank, then press "I paid this" to record it. The app does not move money to referrers. Admins can void unpaid commissions for a fraudulent account.
- **Adult learners can now pay for their own plan** (billing was parents only), which is what lets an invited adult earn their inviter a commission.
- **Needs before launch:** a lawyer to review `/referral-terms` (Ghana consumer-protection, advertising and tax rules; make sure it is not treated as a pyramid or multi-level scheme), a decision on how you collect payout details and tax information, and a fraud routine (watch for the same person using many emails). Referrers must say they earn a commission when they share.

## Launch pack
See `docs/LAUNCH-CHECKLIST.md` (everything a person must still do) and `docs/MODERATOR-GUIDE.md`.

## Moderators and the safeguarding lead
Open `/staff` as a platform admin, then **Roster**, and appoint real adults by email (a safeguarding lead and a deputy, and one or two moderators). The software cannot name people for you. Read `docs/SAFEGUARDING-POLICY.md` first, tick its launch checklist, and consider `STAFF_REQUIRE_MFA=true`. Moderators and the lead should each turn on two-step sign-in under Settings.

## Clubs, AI agents, investor introductions and talent
Four more modules, all **off by default**: `clubs`, `market-agents`, `investors`, `talent`. Each needs vetted adults (club leaders, investors, recruiters, agent sellers), approved by the safeguarding lead at `/staff`. Pages: `/clubs`, `/agents`, `/investors`, `/talent`. Switch them on in the admin module list only after the lead is appointed and the lawyer has seen `docs/legal`.

## Legal drafts, privacy and payouts
`docs/legal/` has the privacy policy, terms of use, payout and tax procedure and a briefing for your lawyer. The public pages `/privacy` and `/terms` show shorter versions. **All are drafts. Fill in the [square brackets] and have a lawyer review them before launch.** Set `DATA_ENCRYPTION_KEY` (see `.env.example`) before anyone saves payout details, and back it up. People must save payout details at Settings before they can be paid or sell for money.

## Account, certificates and alerts
Settings (`/settings`): two-step sign-in, payout details, download my data, delete my account. `/certificates` and `/notifications` for learners and parents. Public certificate check at `/verify/<code>`. See `docs/FEATURE-COVERAGE.md` for what is built and what is not.

## Events and the Showcase look
Turn on the **Events and masterclasses** module in the studio (it is off by default; the page reloads within 15 seconds). Then, as admin, open `/staff` → Events to create an event, publish it, and see registrations. People register at `/events` without an account. Registrations are marked paid by you after you arrange payment. The **Showcase look** button is in the header and on the landing page; each person chooses it for themselves.

## Phone alerts, email and text
Generate VAPID keys with `npx web-push generate-vapid-keys` and put them in `VAPID_*`. Email uses Resend (`RESEND_API_KEY`, `MAIL_FROM`), text uses Arkesel (`ARKESEL_API_KEY`, `ARKESEL_SENDER`; Africa's Talking `AT_*` still works if no Arkesel key is set). Each stays off until its keys exist. Only adults and parents can receive email or text; children never.

## Courses and the learning path
Open **Staff → Courses** (platform admin). Mark exactly one early course free. Give each lesson a `course` in the Content studio. A course with no lessons shows as "coming soon". Plan courses to cover about a month each.

## Sign-in with Google, Microsoft or Apple
Set `WEB_URL`, `PUBLIC_API_URL` and the `OIDC_*` keys. Register `<PUBLIC_API_URL>/auth/sso/<provider>/callback` as the redirect address with each provider.

## Java, C++ and more; voice; olympiads; tools
Host a Judge0 server and set `JUDGE0_URL`; set `WHISPER_URL`/`COQUI_URL` on the AI service. Then switch on the modules **server-languages**, **olympiads** and **integrations** in Studio → Modules. See `docs/SECURITY.md` before launch.

## Download arrow
Works with no setup as an install button (see `.env.example` for optional installer file links per system). Build the web app again after changing those links.

## Bringing the outside services online
1. Put the keys from `.env.example` on the server (email, text, sign-in providers, push). For Java/C++ and voice, run `docker-compose.services.yml` on a separate machine and set `JUDGE0_URL`, `WHISPER_URL`, `COQUI_URL`.
2. Open **Staff → Connections** and press **Test** on each line. Green means it answered.
3. Olympiads, Tools and the code runner are already on. Switch any off in Studio → Modules.
