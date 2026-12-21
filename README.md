# desloop Academy

Accounts, offline-first sync, an installable web app, the AI gateway skeleton, real lessons that work fully offline (M1), a coding lab (M2), an AI mentor and coding coach (M3), parents, teachers and schools with parent consent (M4), Paystack payments (M5), and a content studio where AI drafts lessons and a person approves them (M6). Every lesson step explains why it matters in real life, with an AI "Explain it to me" button, and the interface is built for ages 7 to adult. See `DEPLOY.md` to put it on GitHub and online.

## What works today
- **API (NestJS):** register/login, parent-created student accounts, refresh-token rotation with reuse detection, roles, audit log, rate limits.
- **Offline sync:** lesson progress, quiz attempts and projects are saved on the device first and synced later. Retries are safe. Two devices merge cleanly. Conflicting project edits keep both versions.
- **Web (Next.js):** installable PWA with a service worker. A browser test proves: sign in, go offline, learn, reload offline, reconnect, and a second device sees the progress.
- **AI service (FastAPI):** one gateway tries primary model, secondary model, local Ollama, then pre-written hints with the question queued. Circuit breakers, daily caps, no student ids or contact details sent to models.

- **Lessons (M1):** three starter lessons (HTML, CSS, JavaScript) served by `GET /content/catalog` and `/content/lessons/:id` with ETags. After sign-in every lesson is saved on the device. The player has read, try-it (HTML/CSS, sandboxed preview) and quiz steps. Progress and quiz attempts go through the sync engine, and a learner resumes at the step they stopped on. The browser test finishes a lesson in airplane mode.

- **Coding lab (M2):** learners write HTML, JavaScript and Python. Python runs in the browser with Pyodide, bundled with the app and saved for offline use. Programs run in a background worker, and an endless loop is stopped after 8 seconds. JavaScript and HTML run in a locked-down sandbox frame. Projects save on the device as you type and sync like everything else. Browser test: `node apps/web/e2e/lab.mjs`.
- **AI mentor (M3):** a LangGraph graph in `services/ai` (safety check, then Mentor or Coding Coach) behind the API's `POST /mentor/ask`. The API sends only a pseudonymous reference, never the real student id, and records that a question was asked but not what it said. The coach sees the learner's code. Worrying messages get a caring reply and are never sent to a model. If the AI service or every model is down, or the learner is offline, a hint is shown from the device. Browser test: `node apps/web/e2e/mentor.mjs`.
- **Parents and schools (M4):** parents see their children's progress; teachers see only children whose parent joined the class with a code and can withdraw at any time; school admins see counts only. Teacher views and consent are audit-logged.
- **Real-life explanations:** every lesson has a `realLife` block (what it is, what it does, where it is used, what you could build) and every step has a `why`. The AI explainer is told only those facts, writes for the child's age band, and falls back to the authored text when offline.
- **Content studio (M6):** a platform admin drafts a lesson with the AI Lesson Designer (or pastes one), reviews it, and approves it. Only approved lessons reach learners. Lessons without real-life text or a `why` on every step are refused. Make yourself admin with `npm run make-admin -w @desloop/api -- you@example.com` (use `make-admin:prod` on a server).
- **Studios (phases 2 and 3):** Web Builder, Game Studio, AI Studio, Robotics Lab, Data Lab, ML Lab, Network Lab, Design Studio, Careers, Creator Studio, Cyber Range, IoT, Cloud, DevOps, Blockchain, Startup, Product, Mobile, XR and Simulation labs, Social, Marketplace and Ventures (off until an admin turns them on), and weekly challenges, all switchable by admins, all usable offline except the AI chat.
- **Adult learners:** adults sign up themselves (18+ confirmed), with an adult tone in the AI, a calmer layout, and adult versions of Careers, Data Lab and Creator Studio. See DEPLOY.md.
- **Platform branches:** every product and lab named in the plans is in a registry. Admins switch built branches on and off in the studio. Unbuilt ones are listed with their phase and cannot be switched on. Switching off is enforced on the server.
- **XP, levels, streaks, badges:** derived from real progress, private to each learner. No leaderboard of children.
- **Availability:** load shedding with priorities, readiness and draining, graceful shutdown, DB timeouts, client retries, Caddy load balancing across several copies, Kubernetes manifests, and a drill script. See DEPLOY.md, High availability.
- **Payments (M5):** family plans paid through Paystack (mobile money and card). Price from the server, signed webhook, amount and currency checks, safe against replays. See `DEPLOY.md`.

## Run it
```bash
cp .env.example .env            # then edit JWT_SECRET
docker compose up -d            # Postgres (pgvector) and Redis
npm install
npm run migrate
npm run dev:api                 # http://localhost:3001
npm run dev:web                 # http://localhost:3000
cd services/ai && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn app.main:app --port 8000
```
Tests: `npm test` (needs Postgres at `TEST_DATABASE_URL`, default `postgres://postgres@127.0.0.1:5433/desloop_test`), `cd services/ai && pytest`.
Browser offline tests (`e2e/offline.mjs` for lessons, `e2e/lab.mjs` for the coding lab): start API (with `CORS_ORIGINS=http://localhost:3000`) and `next start`, create a child account, then `node apps/web/e2e/offline.mjs <username> <password>` (needs Playwright). `npm run build` copies the Python runtime into `apps/web/public/pyodide` (about 14 MB, not stored in Git).

- **Safeguarding and staff:** named moderators and a safeguarding lead appointed by an admin (`/staff`), cases that hold no message text, an AI adviser that can only raise risk, and a human who makes every final decision. See `docs/SAFEGUARDING-POLICY.md`.
- **Clubs, AI agents for sale, investor introductions, talent:** built, off by default, each with vetted adults and human approval.
- **Account:** two-step sign-in (authenticator app), payout and tax details (encrypted), download my data, delete my account, certificates with a public check, parent alerts, weekly reports, a founder dashboard, school at-risk flags and multi-campus schools.
- **Events and Showcase look:** an Events module (off by default) with a public page at `/events`: countdown, packages, registration without an account, star feedback, WhatsApp and map links, and an admin tab in `/staff`. A **Showcase look** button (header and landing page) switches to a very dark navy, glow and glass style, remembered on the device. It is modelled on the structure of biggodwin.com. Payment for event packages is arranged by the organiser, not taken in the app.
- **Legal drafts:** privacy policy, terms, payout and tax procedure and a lawyer briefing in `docs/legal/`, with `/privacy` and `/terms` pages. All are drafts for a lawyer to review.
- **What is and is not built:** `docs/FEATURE-COVERAGE.md` checks every requirement in the planning documents.

## Layout
`apps/api` NestJS API and SQL migrations · `apps/web` Next.js PWA · `sites/download` installer download page · `packages/sync-client` the offline engine (IndexedDB + outbox) · `services/ai` Python AI gateway.

## Decisions
- Next.js + NestJS + Python/LangGraph, Postgres, Redis (your decisions).
- Offline sync: client-made UUIDs, outbox with idempotent change ids, cursor pull, per-learner lock on push. Progress takes the furthest step, completion is permanent, quiz attempts only append, project edits that clash become a "(conflict copy)".
- AI always answers: if every model is down the learner gets a hint and the question is queued.

## Known limits (please read)
- Docker Compose, the Dockerfiles and the CI file were not run in the build sandbox. Try them on a staging server first.
- Learner code cannot reach the app or account (sandboxed frames and a worker), but the Python engine and the lab have not had a security review.
- Web tokens sit in localStorage so offline use works. That is exposed to script injection, so keep a strict content policy.
- Child passwords need only 6 characters (usability trade-off). Review with your lawyer and security adviser.
- Registering with an existing email reveals the account exists (rate-limited).
- A refresh-token retry after a lost response revokes the session family. Add a short grace window if this annoys users on poor networks.
- Access tokens are not re-checked against account status for up to 15 minutes.
- The AI daily cap and the queue of unanswered questions are in memory and reset when the AI service restarts. The self-harm word list in `services/ai/app/agents.py` is simple and over-cautious, and must be reviewed by a person before real children use it. pgvector is installed in compose but not used yet.
- The mentor has only been tested against a stub model, not a real provider.
- Three built-in lessons ship with the app. More come from the studio. AI drafts need a configured model and are never published without a human approval. A single admin can approve their own draft: add a second reviewer before you open the studio to a team.
- Quiz answers are sent to the device so grading works offline, so a determined learner can read them.
- The adviser for safeguarding is rule-based ("rules-v1"). A hosted model can sit behind the same endpoint later, but risk may only go up.
- The 18+ check is a tick box. Moderators, the lead, club leaders and investors must be real, checked adults appointed by you.
- Retention periods are proposals in the privacy policy and are not deleted automatically. Notifications are in-app only.
- Legal documents are drafts. Do not publish them without a lawyer.
