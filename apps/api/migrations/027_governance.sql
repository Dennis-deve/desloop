-- Admin governance: AI usage limits, deletion requests, school approval and seats, lesson version history.

-- Small key/value store for platform-wide settings an admin can change (AI limits).
create table platform_settings (
  key         text primary key,
  value       jsonb not null,
  updated_by  uuid references users (id),
  updated_at  timestamptz not null default now()
);

-- One row per person, day and feature. Counts calls only; what was asked is never stored here.
create table ai_usage_daily (
  day      date not null default current_date,
  user_id  uuid not null references users (id) on delete cascade,
  feature  text not null,
  calls    integer not null default 0,
  primary key (day, user_id, feature)
);
create index ai_usage_daily_user_idx on ai_usage_daily (user_id, day);

-- A person asks for their account to be erased; an admin reviews it; a grace period lets them change their mind.
create table deletion_requests (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references users (id),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  reason         text check (reason is null or length(reason) <= 500),
  requested_at   timestamptz not null default now(),
  decided_by     uuid references users (id),
  decided_at     timestamptz,
  decision_note  text check (decision_note is null or length(decision_note) <= 500),
  scheduled_for  timestamptz,
  completed_at   timestamptz
);
create unique index deletion_requests_open on deletion_requests (user_id) where status in ('pending', 'approved');
create index deletion_requests_status_idx on deletion_requests (status, requested_at);

-- Schools start pending and only an admin makes them approved. Seats cap the pupils a school can enrol.
alter table schools
  add column status text not null default 'pending' check (status in ('pending', 'approved', 'suspended')),
  add column seat_limit integer check (seat_limit is null or seat_limit between 0 and 100000),
  add column status_note text,
  add column status_changed_at timestamptz,
  add column status_changed_by uuid references users (id);
-- Schools that already exist keep working: they are approved with no seat cap until an admin sets one.
update schools set status = 'approved', status_changed_at = now();

-- Every publish of a lesson keeps its content, so a bad edit can be rolled back.
create table published_lesson_versions (
  id            bigserial primary key,
  lesson_id     text not null,
  draft_id      uuid references lesson_drafts (id) on delete set null,
  content       jsonb not null,
  published_by  uuid references users (id),
  published_at  timestamptz not null default now(),
  note          text
);
create index published_lesson_versions_lesson_idx on published_lesson_versions (lesson_id, id desc);
insert into published_lesson_versions (lesson_id, draft_id, content, published_by, published_at, note)
  select id, draft_id, content, published_by, published_at, 'First version on record' from published_lessons;
