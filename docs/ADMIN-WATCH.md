# AI Watch (admin)

AI Watch sits in the admin area (**AI Watch** tab; a red number on the tab shows open problems). It looks over the whole app every 5 minutes, says what is wrong in plain words, and gives the steps to fix it. **It only advises. It never changes anything itself.**

## What it watches
| Area | Problems it reports |
|---|---|
| Server errors | Any crash (HTTP 500) grouped by kind, with counts. 5+ times in 2 hours = critical. |
| Database | Slow answers, large size |
| AI service | Not set up, not reachable, knowledge sync failing (e.g. the 404 from an old `desloop-ai` build), daily budget nearly used, kill switch on |
| Messages | Email or SMS not configured, failed sends in the last 24 h, messages stuck over 30 min |
| Security | Many failed sign-ins in an hour, staff two-step sign-in not required |
| Load | Requests being turned away, high memory |
| People work | Safeguarding cases waiting too long (critical), schools awaiting approval, deletion requests waiting over 5 days |
| Settings | Website or API address still set to localhost |

## How it tells you
- Each problem shows **what is happening, likely reasons, and numbered fix steps**. These are written playbooks, so they work even when the AI is down.
- **Explain with AI** asks the AI to look at a problem; **Ask the watcher** answers free questions from the current findings. Both are optional.
- New **critical** problems are emailed to all active platform admins (one email per problem per day). Turn this off with the checkbox on the tab.
- Problems close by themselves when they stop happening (listed under *Recently fixed*). **Snooze 24 hours** hides one you have dealt with.

## Privacy and cost
- Only scrubbed facts reach the AI: routes with ids replaced by `:id`, error text with emails, phone numbers, tokens, keys and connection strings removed. Never names, lesson content or safeguarding details (those show only as counts).
- The checks are plain code and cost nothing. AI is used for new error findings (at most 3 per run) and when you press a button; it counts toward the AI budget and stops if the kill switch is on.

## Setup
1. Merge, then redeploy `desloop-api`, `desloop-web` **and `desloop-ai`** (new `watch_diagnose` and `watch_ask` prompts).
2. Set `RESEND_API_KEY` / `MAIL_FROM` for alert emails.

## Limits
Error counts and load numbers are held in memory briefly and restart with the service. On the free Render plan the app sleeps after 15 minutes, so Watch sleeps too. Checks run every 5 minutes.
