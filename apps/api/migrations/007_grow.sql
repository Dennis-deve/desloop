-- Social, Marketplace and Ventures. See docs/SAFETY-DESIGNS.md for the rules these tables enforce.

-- Social: a parent must switch it on for each child (children 7-17). Adults need no consent.
create table social_consent (
  student_id uuid primary key references users (id) on delete cascade,
  parent_id  uuid not null references users (id) on delete cascade,
  enabled    boolean not null default false,
  updated_at timestamptz not null default now()
);

create table social_posts (
  id         uuid primary key default gen_random_uuid(),
  community  text not null,
  band       text not null check (band in ('7-12', '13-17', 'adult')),
  author_id  uuid not null references users (id) on delete cascade,
  body       text not null check (length(body) between 1 and 500),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'removed')),
  decided_by uuid references users (id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index social_posts_feed_idx on social_posts (community, status, created_at desc);

create table social_reports (
  post_id     uuid not null references social_posts (id) on delete cascade,
  reporter_id uuid not null references users (id) on delete cascade,
  reason      text not null check (length(reason) <= 200),
  created_at  timestamptz not null default now(),
  primary key (post_id, reporter_id)
);

-- Marketplace: only verified adults sell.
create table market_sellers (
  user_id     uuid primary key references users (id) on delete cascade,
  legal_name  text not null check (length(legal_name) between 2 and 120),
  status      text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  reviewed_by uuid references users (id),
  created_at  timestamptz not null default now()
);

create table market_listings (
  id           uuid primary key default gen_random_uuid(),
  seller_id    uuid not null references users (id) on delete cascade,
  title        text not null check (length(title) between 3 and 80),
  description  text not null check (length(description) between 10 and 1000),
  licence      text not null check (licence in ('personal-use', 'classroom-use', 'cc-by', 'cc0')),
  price_minor  integer not null check (price_minor >= 0 and price_minor <= 100000000),
  currency     text not null default 'GHS',
  files        jsonb not null,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'removed')),
  review_note  text,
  reviewed_by  uuid references users (id),
  created_at   timestamptz not null default now()
);
create index market_listings_status_idx on market_listings (status, created_at desc);

create table market_purchases (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references market_listings (id),
  buyer_id     uuid not null references users (id) on delete cascade,
  reference    text not null unique,
  amount_minor integer not null,
  fee_minor    integer not null,
  currency     text not null,
  status       text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  created_at   timestamptz not null default now(),
  paid_at      timestamptz
);
create unique index market_one_paid_idx on market_purchases (listing_id, buyer_id) where status = 'paid';

-- Ventures: adults only, preparation and mentoring. No investments.
create table venture_mentors (
  user_id    uuid primary key references users (id) on delete cascade,
  expertise  text not null check (length(expertise) between 5 and 300),
  conflicts  text not null check (length(conflicts) between 2 and 300), -- conflicts of interest, "None" if none
  status     text not null default 'pending' check (status in ('pending', 'vetted', 'rejected')),
  reviewed_by uuid references users (id),
  created_at timestamptz not null default now()
);

create table venture_profiles (
  founder_id uuid primary key references users (id) on delete cascade,
  name       text not null check (length(name) between 2 and 80),
  pitch      text not null check (length(pitch) between 10 and 600),
  checklist  jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table venture_intros (
  id         uuid primary key default gen_random_uuid(),
  founder_id uuid not null references users (id) on delete cascade,
  mentor_id  uuid not null references venture_mentors (user_id) on delete cascade,
  message    text not null check (length(message) between 5 and 500),
  share_email boolean not null default false, -- the founder's explicit consent to share their email once the mentor accepts
  status     text not null default 'requested' check (status in ('requested', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  unique (founder_id, mentor_id)
);
