-- A class's pacing plan: a course spread over the term, a few lessons a week. One plan per class.
create table class_pacing_plans (
  class_id    uuid primary key references classes (id) on delete cascade,
  course      text not null,
  start_date  date not null,
  per_week    int  not null check (per_week between 1 and 5),
  lesson_ids  text[] not null,
  created_by  uuid references users (id) on delete set null,
  updated_at  timestamptz not null default now()
);
