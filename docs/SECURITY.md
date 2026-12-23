# Security

## What is in place
- **Production refuses to start** with weak settings: short or placeholder `JWT_SECRET`, missing or reused `DATA_ENCRYPTION_KEY`, open or plain-http CORS, rate limits off, default database password.
- **Passwords** hashed; **login lockout**; **rate limits** on every route and tighter ones on sign-in, voice, code runs and exports.
- **Sessions**: short access tokens, single-use refresh tokens in families (a replay kills the family).
- **Two-step sign-in** (authenticator app) for adults, optional to required for staff (`STAFF_REQUIRE_MFA=true`). Sensitive fields (tax IDs, payout accounts, two-step secrets) are encrypted at rest.
- **Sign-in with Google/Microsoft/Apple**: authorization code with PKCE, state and nonce, signature, issuer and audience checks, one-time hand-off code (never a token in the address). Never for children or staff. Unverified emails are never used to take over an existing account.
- **Headers** on web and API: strict Content-Security-Policy, HSTS preload, no framing, no sniffing, no referrer, locked permissions, `Cache-Control: no-store` on API responses, `noindex` on every signed-in screen (public pages are open to search engines; see `docs/SEO.md`).
- **Learner code** never runs on the API: browser sandbox for Python/JS/HTML; a separate Judge0 server for Java/C++ with time, memory and output limits and no network.
- **AI**: personal data removed before any model call; every reply checked by the reply-validation step; distress goes to a human.
- **Children**: no email, SMS, public ranking or outside sign-in. Outside tools are age-filtered.
- **Audit log** for sign-ins, staff actions and exports. Secrets (GitHub tokens) are never logged.
- **Dependencies** audited; `postcss` pinned past a known issue.

## Honest limits
- Nothing makes a system "unhackable". This lowers risk; it does not remove it. Get a professional penetration test before real launch.
- Access tokens sit in browser storage so offline use works. A cross-site-scripting bug would expose them; the strict CSP is the main defence. Keep `dangerouslySetInnerHTML` out of the code.
- The signed-in app is an empty HTML shell that draws itself in the browser (the public pages are server-drawn so Google can read them). This hides the page's HTML, not its JavaScript. Anyone can still read the JavaScript. Real security is on the server.
- One known audit warning remains for `zod` 3 (needs a major upgrade); request bodies are capped at 2 MB, which limits it.
- Provider sign-in, Judge0, Whisper, Coqui, Resend, Arkesel and Africa's Talking are written to their documented interfaces and tested with stand-ins, not against the live services.
- Run `npm audit` and update dependencies regularly.
