-- DesLoop Academy: initial schema (milestone 0)
-- Conventions
--   * Primary keys on synced tables are UUIDs that the client may generate offline.
--   * Synced tables carry: version (per-row edit counter), deleted (soft delete),
--     server_version (global, monotonically increasing, set by trigger) and updated_at.
--   * Rows on synced tables are never hard-deleted by the application.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- identity

create table users (
  id             uuid primary key default gen_random_uuid(),
  role           text not null
                 check (role in ('student', 'parent', 'teacher', 'school_admin', 'platform_admin')),
  email          text,
  username       text,
  password_hash  text not null,
  display_name   text not null,
  age_band       text check (age_band in ('7-12', '13-17')),
  status         text not null default 'active' check (status in ('active', 'disabled')),
  created_by     uuid references users (id),
  failed_logins  int not null default 0,
  locked_until   timestamptz,
  last_login_at  timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint users_has_login_identifier check (email is not null or username is not null),
  constraint users_student_has_username check (role <> 'student' or username is not null),
  constraint users_email_lowercase check (email is null or email = lower(email)),
  constraint users_username_lowercase check (username is null or username = lower(username))
);

create unique index users_email_key on users (email) where email is not null;
create unique index users_username_key on users (username) where username is not null;

create table refresh_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references users (id) on delete cascade,
  family_id    uuid not null,
  token_hash   text not null unique,
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  replaced_by  uuid,
  created_at   timestamptz not null default now()
);

create index refresh_tokens_user_idx on refresh_tokens (user_id);
create index refresh_tokens_family_idx on refresh_tokens (family_id);

create table parent_students (
  parent_id    uuid not null references users (id) on delete cascade,
  student_id   uuid not null references users (id) on delete cascade,
  permissions  jsonb not null default '{"view_progress": true}'::jsonb,
  created_at   timestamptz not null default now(),
  primary key (parent_id, student_id)
);

create index parent_students_student_idx on parent_students (student_id);

-- ---------------------------------------------------------------- audit

create table audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid,             -- no foreign key: audit rows must outlive users
  action     text not null,
  entity     text,
  entity_id  text,
  ip         text,
  meta       jsonb not null default '{}'::jsonb
);

create index audit_log_actor_idx on audit_log (actor_id, at desc);
create index audit_log_action_idx on audit_log (action, at desc);

create function audit_log_is_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_log is append-only';
end;
$$;

create trigger audit_log_no_update_delete
  before update or delete on audit_log
  for each row execute function audit_log_is_append_only();

-- ---------------------------------------------------------------- sync

create sequence sync_version_seq;

create function bump_sync_row() returns trigger
language plpgsql as $$
begin
  new.server_version := nextval('sync_version_seq');
  new.updated_at := now();
  return new;
end;
$$;

-- Change ids that were already applied. Lets a client safely retry a push whose
-- response was lost.
create table sync_applied (
  user_id     uuid not null references users (id) on delete cascade,
  change_id   uuid not null,
  result      jsonb not null,
  applied_at  timestamptz not null default now(),
  primary key (user_id, change_id)
);

-- Lesson progress: one row per student per lesson. Merges to the furthest point reached.
create table lesson_progress (
  id                 uuid primary key,
  student_id         uuid not null references users (id) on delete restrict,
  lesson_id          text not null,
  furthest_step      int not null default 0 check (furthest_step >= 0),
  completed          boolean not null default false,
  client_updated_at  timestamptz not null,
  version            int not null default 1,
  deleted            boolean not null default false,
  server_version     bigint not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (student_id, lesson_id)
);

create index lesson_progress_sync_idx on lesson_progress (student_id, server_version);

create trigger lesson_progress_bump
  before insert or update on lesson_progress
  for each row execute function bump_sync_row();

-- Quiz attempts: append-only.
create table quiz_attempts (
  id              uuid primary key,
  student_id      uuid not null references users (id) on delete restrict,
  quiz_id         text not null,
  score           numeric(7, 2) not null,
  answers         jsonb not null default '[]'::jsonb,
  attempted_at    timestamptz not null,
  version         int not null default 1,
  deleted         boolean not null default false,
  server_version  bigint not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index quiz_attempts_sync_idx on quiz_attempts (student_id, server_version);

create trigger quiz_attempts_bump
  before insert or update on quiz_attempts
  for each row execute function bump_sync_row();

-- Projects (coding lab files). If two devices edit the same version, both are kept.
create table projects (
  id                 uuid primary key,
  student_id         uuid not null references users (id) on delete restrict,
  name               text not null,
  files              jsonb not null default '{}'::jsonb,
  conflict_of        uuid references projects (id),
  client_updated_at  timestamptz not null,
  version            int not null default 1,
  deleted            boolean not null default false,
  server_version     bigint not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index projects_sync_idx on projects (student_id, server_version);

create trigger projects_bump
  before insert or update on projects
  for each row execute function bump_sync_row();
