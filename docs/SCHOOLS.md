# desloop for schools

Everything below is behind the `schools` module toggle (platform admin → Modules).

**Consent model:** schools never bulk-create child accounts. A parent creates the child and joins them to a class with the class join code. The parent's consent is recorded on the class membership.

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
