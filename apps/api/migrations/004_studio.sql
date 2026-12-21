-- Content studio: lessons drafted (by a person or by the AI) and reviewed by a human before children see them.
create table lesson_drafts (
  id           uuid primary key default gen_random_uuid(),
  author_id    uuid not null references users (id),
  track        text not null check (track in ('html', 'css', 'javascript', 'python')),
  status       text not null default 'draft' check (status in ('draft', 'in_review', 'approved', 'rejected')),
  origin       text not null default 'manual' check (origin in ('manual', 'ai')),
  content      jsonb not null,
  reviewer_id  uuid references users (id),
  review_note  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index lesson_drafts_status_idx on lesson_drafts (status, updated_at desc);

create table published_lessons (
  id            text primary key check (id ~ '^[a-z0-9-]+$'),
  draft_id      uuid not null references lesson_drafts (id),
  content       jsonb not null,
  published_by  uuid not null references users (id),
  published_at  timestamptz not null default now()
);
