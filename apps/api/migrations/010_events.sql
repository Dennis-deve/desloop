-- Events: a masterclass or launch page with a countdown, packages, registration and feedback.
create table events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  tagline text not null default '',
  starts_at timestamptz not null,
  venue text not null default '',
  map_url text,
  whatsapp text,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create table event_packages (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  name text not null,
  price_minor integer not null check (price_minor >= 0),
  was_minor integer check (was_minor is null or was_minor >= 0),
  currency text not null default 'GHS',
  perks jsonb not null default '[]',
  best boolean not null default false,
  position integer not null default 0
);
create table event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  package_id uuid not null references event_packages (id),
  name text not null,
  phone text not null,
  email text,
  mode text not null check (mode in ('in_person', 'online')),
  status text not null default 'requested' check (status in ('requested', 'paid', 'cancelled')),
  created_at timestamptz not null default now()
);
create index event_registrations_event_idx on event_registrations (event_id);
create table event_feedback (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  message text not null,
  name text,
  contact text,
  created_at timestamptz not null default now()
);
