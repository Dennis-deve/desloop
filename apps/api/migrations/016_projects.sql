-- Projects: what a learner built in an outside tool (or in-app), linked to the lesson step that asked for it.
create table if not exists showcase_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  lesson_id text,
  step_index int,
  tool text not null,
  title text not null,
  url text,
  kind text not null default 'link' check (kind in ('link','code','note')),
  code_text text,
  note text,
  verified boolean not null default false,
  verified_detail jsonb,
  created_at timestamptz not null default now(),
  check ((kind = 'link' and url is not null) or (kind in ('code','note') and code_text is not null))
);
create index if not exists showcase_projects_user_idx on showcase_projects (user_id, created_at desc);
create unique index if not exists showcase_projects_step_uniq on showcase_projects (user_id, lesson_id, step_index, tool) where lesson_id is not null and kind = 'link';

-- A public, read-only page of a learner's projects. A child's page can only be switched on by a linked parent.
create table if not exists project_shares (
  user_id uuid primary key references users(id) on delete cascade,
  token text not null unique,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
