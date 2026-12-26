-- The admin's own edited version of a course's targeted builder prompt. Without a row, the built-in default is used.
create table curriculum_prompts (
  course_id   text primary key check (course_id ~ '^[a-z0-9-]+$'),
  body        text not null check (length(body) between 20 and 2000),
  updated_by  uuid references users (id),
  updated_at  timestamptz not null default now()
);
