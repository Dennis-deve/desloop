-- Sign-in with other providers, email and SMS, olympiads.
create table sso_identities (
  provider   text not null check (provider in ('google', 'microsoft', 'apple')),
  subject    text not null,
  user_id    uuid not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (provider, subject)
);
create index sso_identities_user on sso_identities (user_id);

-- One-time sign-in steps: the "state" sent to the provider, and the one-time code handed to the web app afterwards.
create table sso_flows (
  id         uuid primary key default gen_random_uuid(),
  state_hash text unique not null,
  provider   text not null,
  nonce      text not null,
  verifier   text not null,
  adult_ok   boolean not null default false,
  expires_at timestamptz not null,
  handoff_hash text unique,
  user_id    uuid references users (id) on delete cascade,
  used_at    timestamptz
);

alter table notify_prefs
  add column email boolean not null default true,
  add column sms boolean not null default false,
  add column phone text;

-- Email and SMS wait here until a sender picks them up. Only adults and parents ever get one; children never do.
create table outbox (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references users (id) on delete cascade,
  channel    text not null check (channel in ('email', 'sms')),
  to_addr    text not null,
  subject    text,
  body       text not null,
  dedupe_key text,
  status     text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  attempts   int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at    timestamptz
);
create unique index outbox_dedupe on outbox (user_id, channel, dedupe_key) where dedupe_key is not null;
create index outbox_queue on outbox (status, created_at) where status = 'queued';

-- Olympiads: timed quiz contests with a window to take part in. Results for children stay private.
create table olympiads (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text not null default '',
  division    text not null check (division in ('7-12', '13-17', 'adult')),
  opens_at    timestamptz not null,
  closes_at   timestamptz not null,
  minutes     int not null check (minutes between 5 and 180),
  questions   jsonb not null,
  published   boolean not null default false,
  created_by  uuid references users (id),
  created_at  timestamptz not null default now(),
  check (closes_at > opens_at)
);
create table olympiad_entries (
  olympiad_id  uuid not null references olympiads (id) on delete cascade,
  user_id      uuid not null references users (id) on delete cascade,
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  score        int,
  max_score    int,
  answers      jsonb,
  primary key (olympiad_id, user_id)
);
