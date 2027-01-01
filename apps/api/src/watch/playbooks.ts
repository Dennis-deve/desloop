export interface Playbook { what: string; why: string[]; fix: string[]; where?: string }
type Ev = Record<string, any>;

/** What each problem means and how to fix it, in plain words. The AI adds to this; it is never the only source. */
export function playbookFor(key: string, ev: Ev = {}): Playbook {
  if (key.startsWith('error:')) {
    return {
      what: `A part of the app crashed while handling ${ev.method ?? 'a request'} ${ev.route ?? ''}. Whoever was using it saw an error.`,
      why: ['A bug in our code (something empty or missing that the code did not expect).', 'Bad data in the database, or a database change that did not run (a migration).', 'A service the app depends on answered with something unusual.'],
      fix: [
        'Open Render → desloop-api → Logs and search for the route and the time in the details below. The full stack trace is there.',
        'If it began right after a deploy, the new code is the likely cause: Render → Events → roll back to the previous deploy while it is fixed.',
        'Press "Explain with AI" for a likely cause and a suggested fix. Copy the stack and message into a new chat with Claude and ask for a patch.',
        'When the error stops happening, this item closes by itself after two quiet hours.',
      ],
      where: 'Render → desloop-api → Logs',
    };
  }
  switch (key) {
    case 'db.slow': return {
      what: `The database is slow to answer (${ev.pingMs} ms for a tiny question; normal is under 50 ms).`,
      why: ['Neon free databases sleep when idle and wake slowly.', 'A heavy query or too many connections at once.', 'The database is close to its size limit.'],
      fix: ['Open the Neon dashboard → your project → Monitoring. Look at connections and CPU.', 'If the numbers are normal and it only happens after quiet periods, it is the free-plan wake-up. A paid Neon plan removes it.', 'If it stays slow, ask the Watch about it, or check for a busy job such as a campaign being sent.'],
      where: 'Neon dashboard → Monitoring',
    };
    case 'ai.off': return {
      what: 'The AI service is not connected. The mentor, playground and course builder run only on built-in hints.',
      why: ['AI_SERVICE_URL is empty in the desloop-api settings.'],
      fix: ['Render → desloop-api → Environment: set AI_SERVICE_URL to the address of desloop-ai (for example https://desloop-ai.onrender.com, with nothing after .com).', 'Set AI_SERVICE_KEY to the same secret value on desloop-api and desloop-ai.', 'Save. Render restarts the API on its own.'],
      where: 'Render → desloop-api → Environment',
    };
    case 'ai.down': return {
      what: 'The AI service does not answer its health check. Learners get basic hints instead of AI answers.',
      why: ['desloop-ai is asleep (free plan sleeps after 15 minutes idle) and is still waking up.', 'desloop-ai crashed or its last deploy failed.', 'AI_SERVICE_URL points to the wrong address.'],
      fix: ['Open https://<your desloop-ai address>/health in a browser. A small "ok" means it is alive; wait a minute and check again.', 'If not, Render → desloop-ai → Events and Logs. Look for a failed deploy or a crash, then redeploy the latest commit.', 'Check that AI_SERVICE_URL on desloop-api is the bare address, with no path or trailing slash.', 'To avoid sleeping, move desloop-ai to a paid plan.'],
      where: 'Render → desloop-ai → Events and Logs',
    };
    case 'ai.knowledge': return {
      what: `Lesson text could not be sent to the AI service (${ev.error ?? 'error'}). The mentor cannot draw on your lessons.`,
      why: ['A 404 means desloop-ai is an old build without the /knowledge/sync route, or AI_SERVICE_URL points at the wrong service.', 'A 401 or 403 means AI_SERVICE_KEY differs between the two services.', 'A timeout means desloop-ai was asleep.'],
      fix: ['Render → desloop-ai → Manual Deploy → Deploy latest commit.', 'Check AI_SERVICE_URL is only the base address, and AI_SERVICE_KEY is identical on both services.', 'Wait up to 15 minutes. The sync retries by itself and this item then closes.'],
      where: 'Render → desloop-ai',
    };
    case 'email.off': return {
      what: 'Email is not set up, so sign-in alerts, password resets, receipts and campaigns cannot be delivered.',
      why: ['RESEND_API_KEY is not set on desloop-api.'],
      fix: ['Create a Resend account, verify your sending domain, and create an API key.', 'Render → desloop-api → Environment: set RESEND_API_KEY and MAIL_FROM. Never put the key in GitHub or chat.'],
      where: 'Render → desloop-api → Environment',
    };
    case 'sms.off': return {
      what: 'Text messages are not set up, so phone confirmation codes and sign-in texts cannot be delivered.',
      why: ['ARKESEL_API_KEY is not set on desloop-api.'],
      fix: ['Arkesel dashboard: create an API key and register a sender name (up to 11 characters).', 'Render → desloop-api → Environment: set ARKESEL_API_KEY and ARKESEL_SENDER.', 'Top up Arkesel credit.'],
      where: 'Render → desloop-api → Environment',
    };
    case 'outbox.failed': return {
      what: `${ev.failed} message(s) failed to send in the last 24 hours${ev.topError ? ` (most common reason: ${ev.topError})` : ''}.`,
      why: ['The provider refused them: wrong or expired API key, unverified sender domain, or no SMS credit.', 'Phone numbers or addresses that are not valid.'],
      fix: ['Look at the reason in the details below. "401/403" means the key is wrong. "insufficient" or "balance" means top up credit.', 'Resend dashboard → Logs, and Arkesel dashboard → SMS logs, show the exact refusal.', 'Fix the setting on Render and save. New messages will go through. Failed ones are not retried automatically.'],
      where: 'Resend dashboard and Arkesel dashboard',
    };
    case 'outbox.stuck': return {
      what: `${ev.queued} message(s) have been waiting more than 30 minutes to be sent.`,
      why: ['The sender job is not running (the API restarted often or crashed).', 'The provider is slow or down.'],
      fix: ['Check the API is healthy in Overview and look for errors in Render → desloop-api → Logs.', 'Check the provider status pages for Resend and Arkesel.', 'Messages are sent in order every minute once things recover.'],
      where: 'Render → desloop-api → Logs',
    };
    case 'auth.attack': return {
      what: `${ev.failed} failed sign-in attempts in the last hour. This is higher than normal and may be someone guessing passwords.`,
      why: ['A bot trying common passwords.', 'A real user who forgot their password and keeps trying.', 'A broken sign-in link or script.'],
      fix: ['Admin → Audit log, filter "auth.login_failed" and see whether the attempts target one account or many.', 'Turn on Cloudflare Turnstile: set TURNSTILE_SECRET on desloop-api and NEXT_PUBLIC_TURNSTILE_SITE_KEY on desloop-web.', 'Accounts lock after repeated failures already. For a targeted account, open People and pause it until the owner is contacted.'],
      where: 'Admin → Audit log',
    };
    case 'load.shed': return {
      what: `The server turned away ${ev.shed} request(s) since the last check because it was overloaded (delay ${ev.lagMs} ms).`,
      why: ['Many people at once on the free plan, which has little memory and CPU.', 'A slow job or heavy query holding the server up.'],
      fix: ['Render → desloop-api → Metrics: look at CPU and memory at that time.', 'If it repeats, move desloop-api to a paid plan with more memory, or add an instance.', 'Check for a campaign or a course-builder run that was active at the same time.'],
      where: 'Render → desloop-api → Metrics',
    };
    case 'ai.budget': return {
      what: `AI use today is at ${ev.percent}% of the daily cap (${ev.calls} of ${ev.cap} questions).`,
      why: ['A busy day, a class using the helper together, or one person sending a lot.'],
      fix: ['Admin → Lessons and AI → AI usage shows who and which helper used the most today.', 'Raise the cap if it is a good busy day, or lower the per-person limits.', 'At 100% everyone is held until tomorrow. Use "Stop all AI helpers" only for emergencies.'],
      where: 'Admin → Lessons and AI',
    };
    case 'ai.paused': return {
      what: 'All AI helpers are switched off by the kill switch.',
      why: ['An admin pressed "Stop all AI helpers".'],
      fix: ['If that was not intended, Admin → Lessons and AI → "Turn AI helpers back on".'],
      where: 'Admin → Lessons and AI',
    };
    case 'safeguarding.overdue': return {
      what: `${ev.count} child-safety case(s) have waited too long for a person to look at them (oldest ${ev.oldestHours} hours).`,
      why: ['Nobody has opened the safeguarding queue.'],
      fix: ['Open the safeguarding queue now and review the oldest case first.', 'Follow your safeguarding policy for escalation. If a child may be in danger, contact the proper authority without waiting.'],
      where: 'Staff area → Safeguarding',
    };
    case 'schools.waiting': return {
      what: `${ev.count} school(s) have been waiting for approval for more than 3 days.`,
      why: ['New schools stay pending until an admin approves them.'],
      fix: ['Admin → Schools and exams: check the school and press Approve (set a seat limit), or Pause it.'],
      where: 'Admin → Schools and exams',
    };
    case 'deletions.overdue': return {
      what: `${ev.count} data-deletion request(s) have waited more than 5 days.`,
      why: ['Nobody has reviewed the deletion queue.'],
      fix: ['Admin → People → Deletion requests: approve (with a waiting time) or decline with a reason. Reply promptly, as data protection rules expect.'],
      where: 'Admin → People',
    };
    case 'config.mfa': return {
      what: 'Staff accounts are not required to use two-step sign-in.',
      why: ['STAFF_REQUIRE_MFA is not set to true on desloop-api.'],
      fix: ['Enable two-step sign-in on your own admin account first (Settings).', 'Then set STAFF_REQUIRE_MFA=true in Render → desloop-api → Environment.'],
      where: 'Render → desloop-api → Environment',
    };
    case 'config.urls': return {
      what: 'The live API is using a localhost address in WEB_URL or PUBLIC_API_URL. Links in emails and sign-in redirects will be broken.',
      why: ['WEB_URL or PUBLIC_API_URL is missing in the Render settings.'],
      fix: ['Render → desloop-api → Environment: set WEB_URL to your website address and PUBLIC_API_URL to the API address, without a trailing slash.'],
      where: 'Render → desloop-api → Environment',
    };
    case 'db.size': return {
      what: `The database is ${ev.mb} MB. The Neon free plan allows about 512 MB; past that it stops accepting writes.`,
      why: ['Logs, audit entries, notifications and sent messages grow over time.'],
      fix: ['Admin → Money and founder → Data clean-up: preview, then turn on RETENTION_ENABLED=true.', 'Or move to a paid Neon plan.'],
      where: 'Admin → Money and founder → Data clean-up',
    };
    case 'memory.high': return {
      what: `The API is using ${ev.mb} MB of memory. The free plan allows 512 MB and restarts the app when it runs out.`,
      why: ['A memory leak, or a large job running.', 'Many simultaneous requests.'],
      fix: ['Render → desloop-api → Metrics → Memory. If it climbs steadily, restart the service and look for the feature in use.', 'A paid plan with more memory solves it for normal growth.'],
      where: 'Render → desloop-api → Metrics',
    };
    default: return { what: 'A problem was detected.', why: [], fix: ['Open the details below and check Render → desloop-api → Logs.'] };
  }
}
