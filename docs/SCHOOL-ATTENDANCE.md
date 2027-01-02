# Attendance register (teachers)

In a class, open **🗓 Attendance**. Pick a day (today by default), tap **Here / Late / Absent / Excused** for each pupil, then **Save register**. "Mark everyone not yet marked as here" speeds up a normal day.

- Only the class teacher can read or write the register. School admins and parents cannot.
- You can fix a day for up to 60 days back. Future days are refused.
- Saving again changes the marks; it never creates duplicates.
- When a pupil is newly marked **Absent**, a parent who has linked to that child gets an in-app notice once for that day ("Kofi was marked absent"). No notice goes to the child.
- The table underneath shows the last 30 days per pupil (here, late, absent, excused, attendance %, counting "late" as attended and ignoring unmarked days) and flags anyone absent 3 or more days in a row.
- Every save is written to the audit log (class, day, number of marks; never names).

Data: table `attendance` (migration 029). Deleting a pupil's account removes their marks.
