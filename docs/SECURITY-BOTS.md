# Keeping bots and AI agents out

What is protected: sign-up, sign-in (and the code step) and the waitlist form. Everything after sign-in already needs a signed-in, role-checked user.

1. **Server check (always on in production).** Requests to those doors from scripts, headless browsers, scrapers and named AI crawlers or agents (GPTBot, ClaudeBot, ChatGPT-User, PerplexityBot, curl, python-requests, Playwright and so on) get a 403. See `apps/api/src/common/bot-guard.ts`.
2. **"I am human" check (optional, recommended).** Create a free Cloudflare Turnstile widget for your domain, then set:
   - on `desloop-web`: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (the site key; it is public)
   - on `desloop-api`: `TURNSTILE_SECRET` (the secret key; keep it in Render only, never in Git or chat)
   Redeploy both. The box then appears on sign-up, sign-in and the waitlist, and the API refuses requests without a token Cloudflare accepts.
3. **robots.txt** tells AI crawlers not to read the site at all. Well-behaved bots obey it; the server check handles the rest.
4. Rate limits already limit tries per minute on these routes.

Honest limit: this stops scripts and agents that identify themselves, and with Turnstile it stops most automation. A person driving a real browser by hand, or a determined tool that imitates one and solves the check, can still get through. That is why children's accounts are made by a parent, and sensitive actions need roles and audit logs.

Local browser tests (Playwright uses a headless browser) must start the API with `BOT_GUARD=off`.
