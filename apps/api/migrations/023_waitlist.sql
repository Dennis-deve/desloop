-- People who want to use desloop at launch, and people who want to join the team, invest or promote it.
create table waitlist (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('learner','parent','school','teacher','team','investor','ambassador')),
  name          text not null check (length(name) between 2 and 120),
  email         text not null check (length(email) between 5 and 200),
  phone         text check (phone is null or length(phone) between 6 and 30),
  country       text check (country is null or length(country) <= 80),
  city          text check (city is null or length(city) <= 80),
  organisation  text check (organisation is null or length(organisation) <= 160),
  message       text check (message is null or length(message) <= 1500),
  details       jsonb not null default '{}'::jsonb,
  source        text check (source is null or length(source) <= 80),
  consent_at    timestamptz not null default now(),
  status        text not null default 'new' check (status in ('new','contacted','interview','accepted','invited','declined','archived')),
  notes         text check (notes is null or length(notes) <= 4000),
  updated_by    uuid references users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index waitlist_email_kind on waitlist (lower(email), kind);
create index waitlist_kind_status on waitlist (kind, status, created_at desc);
