-- Course builder: a plan (parts and lessons) written by the planner agent, and one row per lesson to generate as a draft.
create table course_plans (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references users (id),
  course_id   text not null check (course_id ~ '^[a-z0-9-]+$'),
  title       text not null,
  summary     text not null default '',
  brief       jsonb not null,
  extra       text not null default '',
  running     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table course_plan_items (
  id         uuid primary key default gen_random_uuid(),
  plan_id    uuid not null references course_plans (id) on delete cascade,
  position   integer not null,
  part_index integer not null,
  part_name  text not null,
  title      text not null,
  track      text not null check (track in ('html', 'css', 'javascript', 'python')),
  objective  text not null,
  practical  boolean not null default false,
  tools      text[] not null default '{}',
  status     text not null default 'todo' check (status in ('todo', 'generating', 'drafted', 'failed')),
  draft_id   uuid references lesson_drafts (id) on delete set null,
  review     jsonb,
  error      text,
  unique (plan_id, position)
);
