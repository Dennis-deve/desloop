# Admin tools (platform admin only)

Open `/admin`. New panels, top to bottom:

- **Platform health**: database speed and size, AI service reachable, how busy the API is, and a "needs attention" list (open safeguarding cases, lessons waiting for review, new waitlist sign-ups, locked and paused accounts, failed sign-ins). Refreshes every 30 seconds.
- **People**: search every account by name, email or username. Open one to see parents and children, subscription, sign-in codes, signed-in devices and recent activity. Actions: pause or restore, sign out everywhere, unlock, give free access (1 to 366 days) and end free access. Every action needs a reason where it changes something and is written to the audit log.
  - You cannot act on your own account or on other admins (those are changed in the database).
  - Free access is for a parent or an adult learner (children are covered by their parent). It is stored as the plan `complimentary`; a paid plan is never overwritten or ended here.
  - A paused person's refresh tokens are cancelled at once. Their current short-lived access token can still work until it expires (about 15 minutes).
- **Announcements**: a banner at the top of the app for everyone, parents, children, adult learners, teachers or school admins. Types: news, good news, warning, maintenance (maintenance cannot be closed). Optional end time, and optionally also sent to people's notifications. Turn a notice off any time.
- **Audit log** (bottom): filter by action, person and dates, page through it, and download a CSV (formula-safe). Downloading is itself recorded.

API: `/admin/users`, `/admin/users/:id/{disable,enable,signout,unlock,grant-access,revoke-access}`, `/admin/audit`, `/admin/audit.csv`, `/admin/announcements`, `/admin/health`; public `/announcements/active` and signed-in `/announcements/mine`. Migration 025 adds the announcements table.
