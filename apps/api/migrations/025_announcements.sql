-- Announcements and maintenance notices the admin posts. They show as a banner in the app for the chosen audience.
create table announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(title) between 3 and 80),
  body       text not null default '' check (length(body) <= 500),
  level      text not null default 'info' check (level in ('info', 'success', 'warning', 'maintenance')),
  audience   text not null default 'all' check (audience in ('all', 'parents', 'teachers', 'school_admins', 'children', 'adults')),
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz,
  active     boolean not null default true,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_live_idx on announcements (active, starts_at, ends_at);
