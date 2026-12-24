# desloop for schools

Everything below is behind the `schools` module toggle (platform admin → Modules).

**Two ways a pupil joins a class**
1. *Parent route:* a parent creates the child and joins them with the class join code. The parent's consent is recorded on the class membership.
2. *School route (bulk):* a teacher (or the school admin) opens the class → **Add pupils**, types up to 100 names, and ticks a confirmation that the school holds the parents' or guardians' consent. The platform makes usernames and one-time passwords and prints a login sheet. Each pupil also gets a parent code; a parent enters it under "My child's school gave me a code" to link the account, which switches the consent record to the parent. Every bulk creation is written to the audit log with the confirmation. Teachers/admins can reset a pupil's password for school-made accounts only.

The school is responsible for actually holding that consent (keep the forms). Check this against Ghana's Data Protection Act with your lawyer before launch.

## Teachers (open a class → Classroom)
- **Homework** – assign a lesson from the catalog with a due date and short note. Parents of the class are notified. The teacher sees done / total, overdue, and who is still waiting (first names).
- **Messages** – short class notices to parents (kind `classpost`).
- **Insights** – active this week, quiet learners, lessons where many are stuck, plus plain tips.
- **Reports** – printable term report per learner. "Suggest comment" asks the AI for a draft from the first name and numbers only (no email or surname); the teacher edits and saves.
- **Parent letter** – printable letter with the class join code.

## Students and parents
- "My classroom" card: homework with done marks and the latest class messages (parents see their children's).

## School admins
- **School insights** – per class: learners, % active, homework counts, totals.
- **Invoices** – the school's invoices, printable / save as PDF.

## Limits
AI comment drafts are untested against a real model. No attendance, timetable or bulk roster import yet.
