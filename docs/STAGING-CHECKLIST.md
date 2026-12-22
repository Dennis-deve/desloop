# Staging checklist (do this after every deploy)

1. **Automatic:** `node scripts/smoke.mjs <web-url> <api-url> [ai-url]`. It is read-only and checks pages, security headers, noindex, private data refusing signed-out users, and that the AI service has a learner model.
2. **By hand, about ten minutes** (use test accounts, never real children):
   - Sign up as a parent, add a child, sign in as the child.
   - Child: open the first lesson, finish it, open the practical, save an in-app project. Check the first-week card updates.
   - Parent: see the project under "What your children built"; switch the public link on, open it signed out, switch it off, check the link now says not available.
   - Ask the mentor a question. Say something worrying ("I am being hurt"): a safeguarding case should appear for staff and the child should see a calm, kind reply.
   - Go offline (browser devtools), open a saved lesson, finish it, come back online: progress syncs.
   - Staff: Staff → Connections shows what is and is not configured; Content studio → Course builder previews a prompt.
3. **Look at the logs** for the API and AI service for errors during the run above.
4. **AI quality:** `cd services/ai && python -m evals.run` after any change to the models or prompts.
5. Do not tell families the safeguarding path works until step 2's worrying-message test has been seen working.
