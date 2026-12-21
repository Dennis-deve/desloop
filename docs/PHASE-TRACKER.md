# Development phase tracker

A phase is complete only when its exit criteria are verified; a merged improvement alone does not complete the phase. Update this file as work is verified. Automated tests do not replace real-device, security, safeguarding, or operational reviews.

| Phase | Work | Status and remaining exit criteria |
| --- | --- | --- |
| 1 | Reliable baseline | In progress: CI and setup documented; verify a complete learner journey on the hosted environment, review ZIP history for sensitive data, and verify backups/restore and outstanding feature inventory. |
| 2 | Core learning | In progress: lesson exercise feedback improved; the introductory HTML and CSS exercises have opt-in structural checks. Expand and review curriculum, improve checks for other exercises, test onboarding and learner journeys on phones, and review accessibility and bandwidth. |
| 3 | Offline reliability | In progress: local record/outbox writes and same-ID progress pull merges are atomic, push acknowledgements preserve concurrent local data, and project pulls defer without advancing the cursor when a local mutation is queued. Overlapping sync calls in one client share a single operation; browsers with Web Locks also serialize sync cycles across tabs. New lesson caches are separated by account; older shared lesson caches are retained but no longer used, so lessons must be downloaded again. The learner dashboard distinguishes pending, rejected and conflict outcomes, shows recent rejection history and durable per-device conflict notices until marked reviewed, and warns about shared devices. Conflict notices are device-local, are not isolated by account, and do not resolve conflicts. Canonical-ID changes and edits/deletes during in-flight project pushes still have races; unsupported-browser cross-tab sync, shared-device data isolation, unsynced data migration, conflict recovery, and real-device offline/reconnect behaviour still need work and verification. |
| 4 | Security and safeguarding | In progress: session refresh checks the current session before updating credentials. Browsers with Web Locks serialize token refresh across tabs; a waiting request is abandoned if the session changed and can be retried. Browsers without Web Locks are not protected from cross-tab refresh races. This is not shared-device isolation or server-side revocation. Real-browser testing, independent security, privacy, child-safety, moderation and incident-response review remain required. |
| 5 | AI reliability | In progress elsewhere: provider, safety and quality evaluation and production operations still need independent verification. |
| 6 | Parents, schools and staff | Not complete: verify full role-specific workflows and pilot with appropriate users. |
| 7 | Payments and operations | Not complete: verify sandbox payments, refunds, reconciliation and legal/operational controls before real transactions. |
| 8 | Labs and advanced products | Not complete: review, test and prioritize each lab individually. |
| 9 | Community and growth | Not complete: operational safeguards, moderation staffing, approvals and pilot required before enabling sensitive modules. |
| 10 | Production operations | Not complete: staging, monitoring, backup/restore, rollback, capacity and support ownership require verification. |

See `DEVELOPMENT-BASELINE.md` for setup and release checks. Work on other branches may change these statuses; check current `main` and open pull requests before starting overlapping work.
