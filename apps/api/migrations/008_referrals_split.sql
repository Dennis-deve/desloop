-- Referral program: one level only (a referrer earns on the people they invited, never on those people's invitees).
alter table users add column referred_by uuid references users (id) on delete set null;
create index users_referred_by_idx on users (referred_by) where referred_by is not null;

create table referral_codes (
  user_id           uuid primary key references users (id) on delete cascade,
  code              text not null unique check (code ~ '^[A-Z0-9]{6,12}$'),
  terms_accepted_at timestamptz not null default now(),
  created_at        timestamptz not null default now()
);

create table referral_payouts (
  id           uuid primary key default gen_random_uuid(),
  referrer_id  uuid not null references users (id),
  amount_minor integer not null check (amount_minor > 0),
  currency     text not null,
  note         text,
  paid_by      uuid not null references users (id),
  created_at   timestamptz not null default now()
);

create table referral_commissions (
  id           uuid primary key default gen_random_uuid(),
  referrer_id  uuid not null references users (id),
  referred_id  uuid not null references users (id),
  payment_id   uuid not null unique references payments (id), -- one commission per payment, so a replayed webhook cannot pay twice
  amount_minor integer not null check (amount_minor > 0),
  currency     text not null,
  status       text not null default 'pending' check (status in ('pending', 'paid', 'void')),
  available_at timestamptz not null,   -- the refund holding period ends here
  payout_id    uuid references referral_payouts (id),
  created_at   timestamptz not null default now()
);
create index referral_commissions_referrer_idx on referral_commissions (referrer_id, status);

-- Marketplace split payments: a seller's Paystack subaccount, created from their bank details. We keep only the code, never the account number.
alter table market_sellers add column subaccount_code text;
alter table market_sellers add column payout_label text; -- e.g. "GCB Bank ****1234", for display only
alter table market_purchases add column split boolean not null default false;
