-- Phone notifications (web push) and gentle learning nudges.
create table push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index push_subscriptions_user_idx on push_subscriptions (user_id);

-- A child's settings are controlled by their parent; an adult controls their own.
create table notify_prefs (
  user_id        uuid primary key references users (id) on delete cascade,
  nudges         boolean not null default true,
  push           boolean not null default true,
  daily_cap      integer not null default 3 check (daily_cap between 0 and 5),
  quiet_start    integer not null default 20 check (quiet_start between 0 and 23),
  quiet_end      integer not null default 7 check (quiet_end between 0 and 23),
  tz_offset_min  integer not null default 0 check (tz_offset_min between -840 and 840)
);

alter table notifications add column if not exists url text;
alter table notifications add column if not exists pushed_at timestamptz;
