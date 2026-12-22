# Render + Neon: free-tier staging deployment

This blueprint creates two **free Render web services**, the API and Next.js app. The PostgreSQL database is created separately in Neon. This is a staging/pilot setup, not a production-readiness or child-safety certification. Do not use real children's data or enable payments/community features until security, safeguarding, backups, and operations have been reviewed.

## Before starting

- Connect the GitHub repository to your Render account and create a Neon account/project. The `render.yaml` file must be on the branch Render deploys (normally `main`).
- In Neon create a new, empty database. In its Connect dialog **disable connection pooling** and copy the direct connection string, including its TLS parameters. Keep it secret and put it only in Render's environment settings. The app runs migrations at startup using a session-level advisory lock; a Neon transaction-pooled (`-pooler`) URL is not suitable for those migrations. The same direct URL is used for normal API queries here, with a small pool.
- Locally generate two different random values. For example, run this command twice on a trusted computer:

  ```sh
  node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
  ```

  Use the first as `JWT_SECRET` (at least 48 characters) and the second as `DATA_ENCRYPTION_KEY` (at least 32 characters and different). Do not put the values in Git, screenshots, or chat. Save the data encryption key securely: changing or losing it makes previously encrypted data unreadable.

## Create the Blueprint

1. In the Render dashboard select **New → Blueprint**, connect this repository, and select the branch containing `render.yaml`. Review both services and confirm each uses the free instance type. Names and resulting `onrender.com` URLs may vary if names are taken.
2. Enter `DATABASE_URL`, `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, `CORS_ORIGINS` (API), and `NEXT_PUBLIC_API_URL` (web) in Render's private setup fields, never in source control. `CORS_ORIGINS` must be the exact HTTPS origin of the web service, without a trailing slash; `NEXT_PUBLIC_API_URL` must be the exact HTTPS origin of the API, without a trailing slash.
3. If Render does not show the final service URLs before asking for these values, use temporary, valid HTTPS origins (for example `https://placeholder.example.com`) for those two **non-secret URL fields only**. After the services have been created, copy their actual URLs from Render. Update the API's `CORS_ORIGINS` and the web service's `NEXT_PUBLIC_API_URL` in their Environment pages. Redeploy **both**, including a fresh build of the web app: Next.js embeds `NEXT_PUBLIC_API_URL` at build time. Initial requests won't work correctly until this is done. Render asks for `sync: false` values only on initial Blueprint creation; manage subsequent changes in the dashboard.
4. Check the API logs. Startup runs the numbered migrations against the Neon database (`AUTO_MIGRATE=true`). Visit the API URL plus `/health`; expect an OK response reporting that the database is up. If a migration fails, inspect logs without sharing connection strings or secrets and resolve the issue before accepting data.
5. Open the web URL, create a **test-only** parent and child account, sign in as the child, start a lesson, and verify progress after returning. Then test offline and reconnect on the target device. These checks have not yet been performed on the hosted environment.

The API must be configured with HTTPS CORS origins and strong independent secrets or its production safety checks will refuse to start. If the database wakes slowly, startup/health checks may need a retry. Keep `AUTO_MIGRATE` enabled only while using an unpooled database URL and ensure the database is backed up before later migrations.

## Added since this guide was written
- Also set `WEB_URL` (the web service's https address) and `PUBLIC_API_URL` (the API's https address) on the API, and `NEXT_PUBLIC_SITE_URL` (the web address, or your own domain) on the web service, then redeploy the web service. These feed sign-in with Google/Microsoft/Apple, the sitemap and share previews. See `docs/SEO.md`.
- Search engines: Render's free `onrender.com` address can be listed, but a custom domain ranks better.
- On the free plan the API sleeps when idle, so scheduled jobs (reminders, email) only run while it is awake. Use a paid instance before relying on reminders.

## Important limitations

- Render free services spin down after inactivity; the first request after sleep may take about a minute. Two running services share the workspace's free instance hours. Check current quotas, bandwidth/build limits and possible charges before deploying: https://render.com/docs/free.
- Neon has its own limits and policies. Review the current free plan and backups; do not assume this setup is suitable for important or regulated data.
- Render's local filesystem is ephemeral. Durable server data must remain in PostgreSQL or another appropriate persistent service. Browser offline data remains subject to browser storage limits.
- The Python AI service is the `desloop-ai` service in `render.yaml`; see `docs/AI-MODELS.md` for adding free models. Until `AI_SERVICE_URL` is set the API falls back to built-in hints, and the AI service's distress detection does not run. Do not rely on that fallback as a child-safeguarding system. Voice, external code execution, payments and other integrations need separate configuration and review.
- This blueprint and Neon connection have not been exercised against actual Render/Neon accounts in this environment. Verify deploy logs, health, security, and the full learner flow before a pilot.
