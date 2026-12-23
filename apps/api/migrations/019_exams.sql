-- Certification exams. Questions come from the quiz steps of a course's lessons and are graded on the server.
create table exams (
  id            text primary key check (id ~ '^[a-z0-9-]+$'),
  title         text not null check (length(title) between 3 and 120),
  course_id     text not null,
  questions     integer not null check (questions between 3 and 60),
  minutes       integer not null default 45 check (minutes between 5 and 240),
  pass_percent  integer not null default 70 check (pass_percent between 1 and 100),
  fee_minor     integer not null default 0 check (fee_minor >= 0),
  currency      text not null default 'GHS' check (length(currency) = 3),
  active        boolean not null default true,
  created_by    uuid not null references users (id),
  created_at    timestamptz not null default now()
);
create table exam_entries (
  id            uuid primary key default gen_random_uuid(),
  exam_id       text not null references exams (id),
  student_id    uuid not null references users (id) on delete cascade,
  payer_id      uuid not null references users (id),
  reference     text not null unique,
  amount_minor  integer not null check (amount_minor >= 0),
  currency      text not null,
  status        text not null default 'pending' check (status in ('pending', 'paid', 'started', 'done', 'failed')),
  picked        jsonb,
  started_at    timestamptz,
  score         integer,
  passed        boolean,
  certificate   text,
  created_at    timestamptz not null default now(),
  paid_at       timestamptz
);
create index exam_entries_student_idx on exam_entries (student_id, exam_id);
