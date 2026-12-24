-- Classroom: homework set by a teacher, class announcements, and the teacher's own words on a term report.
create table assignments (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references classes (id) on delete cascade,
  teacher_id  uuid not null references users (id),
  lesson_id   text not null,
  title       text not null,
  note        text check (note is null or length(note) <= 300),
  due_on      date,
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index assignments_class_idx on assignments (class_id, created_at desc);
create table class_posts (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references classes (id) on delete cascade,
  teacher_id  uuid not null references users (id),
  body        text not null check (length(body) between 1 and 600),
  created_at  timestamptz not null default now()
);
create index class_posts_class_idx on class_posts (class_id, created_at desc);
create table report_comments (
  class_id    uuid not null references classes (id) on delete cascade,
  student_id  uuid not null references users (id) on delete cascade,
  term        text not null check (length(term) between 1 and 40),
  body        text not null check (length(body) between 1 and 800),
  updated_at  timestamptz not null default now(),
  primary key (class_id, student_id, term)
);
