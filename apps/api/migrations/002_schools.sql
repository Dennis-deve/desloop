-- Schools, classes and parent consent.
-- A teacher only ever sees a student whose parent entered the class code (class_students.consented_by).
create table schools (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 2 and 120),
  created_by  uuid not null references users (id),
  -- Set by DesLoop staff after checking the school is real. Parents see this when they are asked to join a class.
  verified    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table school_members (
  school_id   uuid not null references schools (id) on delete cascade,
  user_id     uuid not null references users (id) on delete cascade,
  role        text not null check (role in ('admin', 'teacher')),
  created_at  timestamptz not null default now(),
  primary key (school_id, user_id)
);
create index school_members_user_idx on school_members (user_id);

create table classes (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools (id) on delete cascade,
  teacher_id  uuid not null references users (id),
  name        text not null check (length(name) between 1 and 80),
  join_code   text not null unique check (join_code ~ '^[A-Z2-9]{8}$'),
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index classes_teacher_idx on classes (teacher_id);

create table class_students (
  class_id      uuid not null references classes (id) on delete cascade,
  student_id    uuid not null references users (id) on delete cascade,
  consented_by  uuid not null references users (id),
  created_at    timestamptz not null default now(),
  primary key (class_id, student_id)
);
create index class_students_student_idx on class_students (student_id);
