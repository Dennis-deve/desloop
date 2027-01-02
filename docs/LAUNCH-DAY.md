# Launch day, in order

Do these top to bottom. Each step says what to do, where, and how you know it worked. Only you can do most of them, because they need your accounts. Tick as you go.

Nothing here needs code. Never paste a key, password or token into chat, GitHub or a screenshot. Keys go only into the Render or GitHub secret boxes named below.

## 1. Today: stop the leak (5 minutes)
- [ ] Go to console.groq.com → API keys. **Delete** the key that was pasted in chat (it starts `gsk_aKn3`), then create a new one. Put the new key only into Render → `desloop-ai` → Environment → `AI_PRIMARY_API_KEY` (and `AI_STUDIO_API_KEY` if you use the same provider there).
- Worked when: `desloop-ai` redeploys and the AI Watch tab shows no "AI service" problem.

## 2. Merge the work (10 minutes)
- [ ] On GitHub open Pull requests and merge, in any order: attendance (#61), term plans (#62), privacy and backups (#63), and this checklist. Read the privacy wording in #63 first, since it changes your approved legal text.
- [ ] In Render, redeploy `desloop-api`, `desloop-web` and **`desloop-ai`** (the AI service needs the newest version for AI Watch and the course tools). The API applies the new database tables by itself when it starts.
- Worked when: the three services show "Live" and `https://desloop-web.onrender.com` loads.

## 3. Render settings (30 minutes)
Render → each service → Environment. Secrets are pasted here and nowhere else.

`desloop-api`:
- [ ] `WEB_URL` = your website address, `PUBLIC_API_URL` = the API address, `CORS_ORIGINS` = the website address. (AI Watch warns if these still say localhost.)
- [ ] `AI_SERVICE_URL` = the `desloop-ai` address, `AI_SERVICE_KEY` = a long random value. **The same value must be on `desloop-ai`.**
- [ ] `STAFF_REQUIRE_MFA` = `true`.
- [ ] `RESEND_API_KEY` and `MAIL_FROM` (email, step 5). `ARKESEL_API_KEY` and `ARKESEL_SENDER` (texts, step 5).
- [ ] `TURNSTILE_SECRET` (step 6).
- [ ] `JWT_SECRET` and `DATA_ENCRYPTION_KEY`: long random values, **set once and never changed** (changing the encryption key makes stored tax and payout details unreadable). Keep copies in your password manager.
- [ ] `RETENTION_ENABLED` stays `false` until you have previewed the clean-up in Admin, then set `true`.

`desloop-web`:
- [ ] `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, and the three `NEXT_PUBLIC_LEGAL_*` values (step 7). These are read when the site is built, so **redeploy the web service after changing them**.

If the Build Command typed in the Render dashboard differs from `render.yaml`, the repository's `.npmrc` keeps builds working either way.
- Worked when: the AI Watch tab (Admin → AI Watch → Check now) shows no red items.

## 4. Your admin account (5 minutes)
- [ ] Register a normal parent account on the live site with your own email, phone and username.
- [ ] In Neon → SQL editor run (with your email in place of the example):
  `update users set role='platform_admin' where lower(email)='you@example.com' and role<>'student' and status='active';`
- [ ] Sign out and in. Open `/admin`. Turn on two-step sign-in for it.
- Worked when: the admin menu appears with AI Watch at the top.

## 5. Email and texts (a day or two, because of approvals)
- [ ] **Resend:** create an account, verify your sending domain (add the DNS records it shows), create an API key, then set `RESEND_API_KEY` and `MAIL_FROM` (for example `desloop <hello@yourdomain>`).
- [ ] **Arkesel:** create an account, register a sender name (approval can take days), buy a little credit, then set `ARKESEL_API_KEY` and `ARKESEL_SENDER`.
- [ ] Send yourself a test: sign in from a private window and check the sign-in email and text arrive; check the phone confirmation code arrives at sign-up.
- Worked when: AI Watch shows no "email" or "text" problem and both messages arrive.

## 6. Bot protection
- [ ] Cloudflare → Turnstile → add your site. Put the **secret** key in `desloop-api` (`TURNSTILE_SECRET`) and the **site** key in `desloop-web` (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`), then redeploy both.
- Worked when: sign-up and sign-in still work in a normal browser.

## 7. Legal and registration (start now, these take longest)
- [ ] Register the business (Destech Solutions) if it is not registered.
- [ ] Register with the Ghana Data Protection Commission as a data controller. When you have the numbers, set `NEXT_PUBLIC_LEGAL_EMAIL`, `NEXT_PUBLIC_LEGAL_REGISTRATION`, `NEXT_PUBLIC_LEGAL_DPC_NUMBER` on `desloop-web` and redeploy it.
- [ ] Have the privacy policy and terms read by a lawyer or someone you trust (`docs/LAUNCH-CHECKLIST.md`).
- [ ] Name a safeguarding lead and read `docs/MODERATOR-GUIDE.md` before children use Social features. Keep Social off for the pilot.

## 8. Servers and database (before real children's data)
- [ ] Move `desloop-api`, `desloop-web` and `desloop-ai` off the free plan so they do not sleep (a sleeping site feels broken to a new visitor), and keep the database on a paid Neon plan with its own backups on.
- [ ] Set up the daily backup: `docs/BACKUP-AND-RESTORE.md` (two GitHub secrets, one manual run, **keep the passphrase outside GitHub**), and practise one restore.

## 9. Final check, then open the doors slowly
- [ ] As a parent: register, add a child, sign in as the child, finish a lesson, ask the AI mentor one question.
- [ ] As a teacher with a test school: approve the school in Admin → Schools, create a class, import pupils from a CSV, mark attendance, set a term plan week as homework.
- [ ] Admin → AI Watch → Check now: all clear, and email alerts on.
- [ ] Admin → AI usage: set daily limits you are happy to pay for.
- [ ] Start with a small pilot: a few families and one school. Look at AI Watch and the AI usage numbers each morning for the first two weeks.

## If something goes wrong
- The app looks broken: Admin → AI Watch. It says what and how to fix it.
- The database is damaged or lost: `docs/BACKUP-AND-RESTORE.md`.
- A child-safety report arrives: follow `docs/SAFEGUARDING-POLICY.md`; the safeguarding lead decides.
- A key was exposed: revoke it at its provider, create a new one, update Render. Never reuse the old one.
