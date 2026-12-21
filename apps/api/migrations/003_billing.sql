-- Paid plans. One family subscription per parent covers all of that parent's children.
create table payments (
  id            uuid primary key default gen_random_uuid(),
  parent_id     uuid not null references users (id),
  plan_id       text not null,
  reference     text not null unique,            -- ours; sent to Paystack and echoed back
  amount_minor  int not null check (amount_minor > 0),   -- pesewas, taken from the server's plan, never from the browser
  currency      text not null check (length(currency) = 3),
  interval_days int not null check (interval_days > 0),
  status        text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  provider_id   text,                            -- Paystack's transaction id
  created_at    timestamptz not null default now(),
  paid_at       timestamptz
);
create index payments_parent_idx on payments (parent_id, created_at desc);

create table subscriptions (
  parent_id          uuid primary key references users (id),
  plan_id            text not null,
  current_period_end timestamptz not null,
  updated_at         timestamptz not null default now()
);
