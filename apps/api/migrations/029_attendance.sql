-- Attendance register: one mark per pupil per class per day, kept by the class teacher.
create table attendance (
  class_id    uuid not null references classes (id) on delete cascade,
  student_id  uuid not null references users (id) on delete cascade,
  day         date not null,
  status      text not null check (status in ('present', 'absent', 'late', 'excused')),
  note        text,
  marked_by   uuid references users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (class_id, student_id, day)
);
create index attendance_class_day_idx on attendance (class_id, day);
