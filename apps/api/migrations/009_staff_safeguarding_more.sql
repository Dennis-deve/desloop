-- Staff, safeguarding, clubs, AI agents for sale, investor introductions, talent, certificates,
-- notifications, two-step sign-in and payout/tax details.

-- ---- Named staff. platform_admin always counts as both. Staff are adults.
create table staff_roles (
  user_id      uuid not null references users (id) on delete cascade,
  role         text not null check (role in ('moderator', 'safeguarding_lead')),
  appointed_by uuid references users (id),
  created_at   timestamptz not null default now(),
  primary key (user_id, role)
);

-- ---- Safeguarding cases. The AI flags and advises; only people decide.
-- A case never stores what a child typed. Distress cases hold the fact and the time, nothing else.
create table safeguarding_cases (
  id           uuid primary key default gen_random_uuid(),
  source       text not null check (source in ('distress', 'report', 'ai_flag', 'staff')),
  ref_id       uuid,
  subject_id   uuid references users (id) on delete set null,
  band         text check (band in ('7-12', '13-17', 'adult')),
  summary      text not null check (length(summary) between 3 and 400),
  report_count int not null default 0,
  risk         text not null default 'medium' check (risk in ('low', 'medium', 'high', 'critical')),
  ai_risk      text check (ai_risk in ('low', 'medium', 'high', 'critical')),
  ai_reasons   jsonb not null default '[]',
  ai_steps     jsonb not null default '[]',
  status       text not null default 'open' check (status in ('open', 'escalated', 'closed')),
  decision     text,
  decided_by   uuid references users (id),
  decided_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index safeguarding_open_ref_idx on safeguarding_cases (source, ref_id) where ref_id is not null and status <> 'closed';
create index safeguarding_status_idx on safeguarding_cases (status, risk, created_at);

create table safeguarding_notes (
  id         uuid primary key default gen_random_uuid(),
  case_id    uuid not null references safeguarding_cases (id) on delete cascade,
  author_id  uuid references users (id),
  kind       text not null check (kind in ('note', 'ai_advice', 'decision', 'escalation')),
  body       text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- ---- Clubs: led by two vetted adults, one age band, joined with consent, no private messages.
create table club_leaders (
  user_id     uuid primary key references users (id) on delete cascade,
  statement   text not null check (length(statement) between 10 and 500),
  status      text not null default 'pending' check (status in ('pending', 'vetted', 'rejected')),
  reviewed_by uuid references users (id),
  created_at  timestamptz not null default now()
);
create table clubs (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(name) between 3 and 60),
  blurb      text not null check (length(blurb) between 10 and 300),
  band       text not null check (band in ('7-12', '13-17', 'adult')),
  status     text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  created_by uuid not null references users (id),
  decided_by uuid references users (id),
  created_at timestamptz not null default now()
);
create table club_leads (
  club_id  uuid not null references clubs (id) on delete cascade,
  user_id  uuid not null references users (id) on delete cascade,
  accepted boolean not null default false,
  primary key (club_id, user_id)
);
create table club_members (
  club_id    uuid not null references clubs (id) on delete cascade,
  user_id    uuid not null references users (id) on delete cascade,
  status     text not null default 'requested' check (status in ('requested', 'member', 'declined', 'removed')),
  created_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

-- ---- Marketplace: AI agents for sale are listings of kind 'agent'.
alter table market_listings add column kind text not null default 'file' check (kind in ('file', 'agent'));

-- ---- Investor introductions: vetted investors, founder consent, no money moves through desloop.
create table investor_profiles (
  user_id     uuid primary key references users (id) on delete cascade,
  firm        text not null check (length(firm) between 2 and 120),
  focus       text not null check (length(focus) between 5 and 300),
  evidence    text not null check (length(evidence) between 10 and 500),
  conflicts   text not null check (length(conflicts) between 2 and 300),
  status      text not null default 'pending' check (status in ('pending', 'vetted', 'rejected')),
  reviewed_by uuid references users (id),
  created_at  timestamptz not null default now()
);
create table investor_intros (
  id          uuid primary key default gen_random_uuid(),
  founder_id  uuid not null references users (id) on delete cascade,
  investor_id uuid not null references users (id) on delete cascade,
  message     text not null check (length(message) between 5 and 500),
  share_email boolean not null default false,
  status      text not null default 'requested' check (status in ('requested', 'accepted', 'declined')),
  created_at  timestamptz not null default now(),
  unique (founder_id, investor_id)
);

-- ---- Talent and recruiters: adults opt in; recruiters are verified; nobody under 18 is ever listed.
create table recruiters (
  user_id     uuid primary key references users (id) on delete cascade,
  company     text not null check (length(company) between 2 and 120),
  purpose     text not null check (length(purpose) between 10 and 300),
  status      text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  reviewed_by uuid references users (id),
  created_at  timestamptz not null default now()
);
create table talent_profiles (
  user_id    uuid primary key references users (id) on delete cascade,
  headline   text not null check (length(headline) between 5 and 120),
  skills     text not null check (length(skills) between 2 and 300),
  visible    boolean not null default false,
  updated_at timestamptz not null default now()
);
create table talent_contacts (
  id           uuid primary key default gen_random_uuid(),
  recruiter_id uuid not null references users (id) on delete cascade,
  talent_id    uuid not null references users (id) on delete cascade,
  message      text not null check (length(message) between 5 and 500),
  share_email  boolean not null default false,
  status       text not null default 'requested' check (status in ('requested', 'accepted', 'declined')),
  created_at   timestamptz not null default now(),
  unique (recruiter_id, talent_id)
);

-- ---- Certificates: one per learner per track, checked by a public code.
create table certificates (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references users (id) on delete cascade,
  track      text not null,
  code       text not null unique check (code ~ '^[A-Z0-9]{10}$'),
  issued_at  timestamptz not null default now(),
  unique (student_id, track)
);

-- ---- In-app notifications (parents' milestone alerts and weekly reports).
create table notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users (id) on delete cascade,
  kind       text not null,
  title      text not null,
  body       text not null,
  dedupe     text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create unique index notifications_dedupe_idx on notifications (user_id, dedupe) where dedupe is not null;
create index notifications_user_idx on notifications (user_id, created_at desc);

-- ---- Two-step sign-in (authenticator app). The secret is stored encrypted.
create table user_mfa (
  user_id        uuid primary key references users (id) on delete cascade,
  secret_enc     text not null,
  enabled        boolean not null default false,
  recovery_hashes jsonb not null default '[]',
  enabled_at     timestamptz
);

-- ---- How people are paid and how tax is declared. Numbers are encrypted; only the last four are shown.
create table payee_profiles (
  user_id        uuid primary key references users (id) on delete cascade,
  legal_name     text not null check (length(legal_name) between 2 and 120),
  country        text not null check (country ~ '^[A-Z]{2}$'),
  residency      text not null check (residency in ('resident', 'non_resident')),
  tax_id_enc     text,
  tax_id_last4   text,
  no_tax_id_reason text,
  method         text not null check (method in ('mobile_money', 'bank', 'paystack')), -- 'paystack': the bank details live with Paystack, we hold tax details only
  provider       text,
  account_enc    text,
  account_last4  text,
  declared_at    timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (tax_id_enc is not null or no_tax_id_reason is not null),
  check (method = 'paystack' or (account_enc is not null and account_last4 is not null and provider is not null))
);

-- ---- Account deletion keeps the money and audit records the law asks us to keep, and nothing else.
alter table users add column deleted_at timestamptz;

-- ---- Schools with more than one campus. A class can belong to a campus; counts roll up per campus.
create table campuses (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools (id) on delete cascade,
  name       text not null check (length(name) between 2 and 80),
  created_at timestamptz not null default now(),
  unique (school_id, name)
);
alter table classes add column campus_id uuid references campuses (id) on delete set null;
