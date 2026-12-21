# Development baseline and release checklist

This is a working baseline, not a certification that the product or every feature is ready for production.

## Local setup

Prerequisites: Node.js 22, npm, Python 3.12 (the AI CI version), and Docker Compose. The API needs PostgreSQL. The example credentials below are for local development only. Never use a production database for tests: the API tests truncate tables.

1. From the repository root, copy `.env.example` to `.env` and replace `JWT_SECRET` with a local value of at least 32 characters. The API reads environment variables; it does not automatically load the root `.env` file.
2. Start the local services and install dependencies:

   ```sh
   docker compose up -d
   npm ci
   ```

3. In one terminal, start the API with the environment file loaded by Node:

   ```sh
   node --env-file=.env "$(command -v npm)" run dev:api
   ```

   `AUTO_MIGRATE=true` in the example file runs migrations when the API starts. Alternatively run `node --env-file=.env "$(command -v npm)" run migrate` first. Wait for PostgreSQL to become healthy before starting the API.
4. In a second terminal, start the web app:

   ```sh
   node --env-file=.env "$(command -v npm)" run dev:web
   ```

   Open `http://localhost:3000` on the same computer. For access from another device, configure reachable web/API addresses and CORS; `localhost` on a phone means the phone itself.
5. The AI service is optional for starting the other services. To run it in a third terminal:

   ```sh
   python3 -m venv .venv
   .venv/bin/pip install -r services/ai/requirements-dev.txt
   cd services/ai
   ../../.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

   Set matching `AI_SERVICE_KEY` values in the API and AI service environments and configure a provider to use a model. Without a provider, the AI gateway uses built-in hints. The AI process does not load the root `.env` automatically; explicitly supply the environment variables to that process. Do not expose an unconfigured AI service publicly.

## Tests

```sh
npm run typecheck
npm run test -w @desloop/web
npm run test -w @desloop/sync-client -- --runInBand
npm run build
cd services/ai && ../../.venv/bin/pytest -q
```

The full `npm test` includes API integration tests requiring a **separate disposable PostgreSQL database**. By default it connects to `postgres://postgres@127.0.0.1:5433/desloop_test`; the regular Compose database on port 5432 is not this test database. For example, with Docker available:

```sh
docker run --rm -d --name desloop-test-db -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=desloop_test -p 127.0.0.1:5433:5432 postgres:16
# Wait until: docker exec desloop-test-db pg_isready -U postgres -d desloop_test
npm test
docker stop desloop-test-db
```

Do not expose this trust-authenticated test database to the network. To use another disposable database, set `TEST_DATABASE_URL` when running `npm test`. GitHub Actions also creates a PostgreSQL service for this suite. Browser scripts in `apps/web/e2e/` require additional setup and running services; they are not included in `npm test`.

## Observed baseline (2026-12-21)

- Local: Node 22 typecheck, web unit tests (56), sync-client tests (36), and production build passed.
- Local: AI tests passed (60) on Python 3.11 after adding `pythonpath = .` to `services/ai/pytest.ini`. Both `pytest -q` from the AI directory and invoking pytest on the tests from the repository root worked. CI uses Python 3.12 and must be rerun to verify there.
- GitHub Actions run `50726750304` on the merged source: Node job passed `npm ci`, typecheck, the full `npm test` with PostgreSQL, and build. The AI job failed at `pytest -q`. Its logs could not be retrieved in this environment; the locally reproduced import failure is a likely cause, not a confirmed reading of those logs.
- This environment did not have Docker or PostgreSQL, so the local API integration suite, Compose setup, and browser journey were not re-run here. AI provider, payments, deployment, and real-device offline behaviour were not verified.

## Feature inventory: evidence, not certification

| Area | Evidence in repository | Baseline status |
| --- | --- | --- |
| Accounts, API, and PostgreSQL | Controllers, SQL migrations, integration tests | Node CI passed; complete user journey not independently verified here |
| Lessons | Three built-in lessons plus published database content | Implementation exists; content quality and complete journey need review |
| Offline progress and projects | IndexedDB, outbox and server sync; unit and browser scripts | Unit tests passed; real-device and shared-account testing pending |
| AI mentor | Python service, provider fallback and safety rules | Local tests passed; real provider and production safeguarding unverified |
| Parent, school and staff | API modules, UI and database tables | Present; role-specific end-to-end review pending |
| Payments and external integrations | Paystack, SSO, email/SMS and Judge0 code | Requires configuration and sandbox/integration verification |
| Labs and community | Registry, UI and API modules | Vary by feature; some are simulations or disabled by default; individually verify before release |
| Production operations | Deployment and CI configurations | Actual deployment, backups, monitoring and recovery unverified |

See `FEATURE-COVERAGE.md` and the module registry for a more detailed inventory; neither is a substitute for testing.

## Release checklist

- [ ] Run CI on the exact release commit; record the run link and resolve failures.
- [ ] Run a learner journey: parent registration, child creation, child sign-in, lesson, exercise, progress and return.
- [ ] Run offline/reconnect and shared-device tests on supported phones and browsers.
- [ ] Review access control, staff MFA, safeguarding and privacy with accountable reviewers.
- [ ] Test configured integrations in sandbox environments; leave unready modules disabled.
- [ ] Verify production configuration, backups and a restore, monitoring, and rollback.
- [ ] Record outstanding issues, owners, and explicit release approval.
- [ ] Review the uploaded ZIP and its embedded Git history for sensitive data before deciding its retention; removing a file does not erase Git history.
