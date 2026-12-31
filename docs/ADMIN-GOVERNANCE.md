# Admin governance: AI limits, deletion requests, school approval, lesson rollback

All four live in the staff area (platform admin only). Every change is written to the audit log.

## AI usage and cost limits
- Every AI helper (mentor, playground, agents, lesson and course writing) is counted per person per day. Only counts are stored, never what was asked.
- Set in **AI usage and cost limits**: questions per child, per adult and for everyone together per day, plus an estimated dollar cost per question. Defaults: 20, 60, 5000, $0.002.
- When a child or adult reaches the limit the helper answers with a friendly "back tomorrow" message. When the everyone-together cap is reached, all non-admin users are held.
- **Stop all AI helpers** pauses every helper for everyone, admins included. Use it if a bill is running away.
- Dollar figures are estimates (questions times the price you enter). Check real cost on the Groq dashboard.
- Voice and text-to-speech calls are not counted yet.

## Deletion requests
- Adults, parents and teachers ask in **Settings → Your data**, with their password. Children's accounts are deleted by their parent. Admin accounts cannot use the queue.
- A parent must remove their children first.
- An admin approves with a waiting time (0 to 30 days, default 7) or declines with a reason. The person is emailed, and can cancel in Settings until the day.
- Approved requests are erased by a job that runs every 10 minutes. Erasure removes name, email, phone, posts, and queued messages. Payment and audit records the law requires stay, with the name removed.
- The old instant "delete" endpoint still exists for scripts. The Settings screen now uses the queue.

## School approval and seats
- A new school starts **waiting**. Its owner can set up classes, but adding pupils (bulk create or a parent joining by class code) is blocked until an admin approves.
- On approval the admin sets a seat limit (empty means no limit). A seat is one pupil in any of the school's active classes. Past the limit, adding pupils is refused with a clear message.
- **Pause** blocks adding pupils and tells the owner why. Existing pupils keep learning.
- Schools that existed before this change were approved automatically with no limit.

## Lesson history and rollback
- Every lesson publish is kept as a version. **Lesson history and rollback** lists published lessons and their versions.
- Put an earlier version live with a reason. The version that was live stays in the list, so a rollback can itself be undone.
- Built-in lessons cannot be rolled back (they are part of the code).
