-- AI Watch: the admin-side monitor. Server errors it has seen, and the problems it is tracking.

-- Server errors (real faults, not "wrong password"), one row per kind of error. Text is scrubbed of personal data before it is stored.
create table app_errors (
  id           bigserial primary key,
  fingerprint  text not null unique,
  method       text,
  route        text,
  status       integer not null default 500,
  message      text not null,
  stack        text,
  occurrences  integer not null default 1,
  first_seen   timestamptz not null default now(),
  last_seen    timestamptz not null default now()
);
create index app_errors_last_seen_idx on app_errors (last_seen desc);

-- One row per problem. It stays open while the check keeps finding it, and closes itself when the problem is gone.
create table watch_findings (
  key            text primary key,
  area           text not null,
  severity       text not null check (severity in ('critical', 'warning', 'info')),
  title          text not null check (length(title) <= 200),
  evidence       jsonb not null default '{}',
  status         text not null default 'open' check (status in ('open', 'snoozed', 'resolved')),
  first_seen     timestamptz not null default now(),
  last_seen      timestamptz not null default now(),
  occurrences    integer not null default 1,
  snoozed_until  timestamptz,
  resolved_at    timestamptz,
  explanation    jsonb,
  notified_at    timestamptz
);
create index watch_findings_status_idx on watch_findings (status, severity);
