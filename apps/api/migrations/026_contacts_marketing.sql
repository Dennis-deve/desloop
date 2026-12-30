-- Contacts: every grown-up account has a username and a phone contact (alongside the email). The phone is used to deliver
-- messages and can be used to sign in once it has been confirmed with a code.
alter table users add column phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');
alter table users add column phone_verified_at timestamptz;
create unique index users_phone_verified_key on users (phone) where phone_verified_at is not null;
create index users_phone_idx on users (phone) where phone is not null;
-- Phones people already gave for text messages count as unconfirmed contacts.
update users u set phone = p.phone from notify_prefs p where p.user_id = u.id and p.phone ~ '^\+[1-9][0-9]{7,14}$' and u.phone is null;

create table phone_codes (
  user_id    uuid primary key references users (id) on delete cascade,
  phone      text not null,
  code_hash  text not null,
  expires_at timestamptz not null,
  attempts   int not null default 0,
  sent_at    timestamptz not null default now()
);

-- What each person wants to receive. Sign-in alerts are on by default; marketing email is off until they say yes.
alter table notify_prefs
  add column signin_email boolean not null default true,
  add column signin_sms boolean not null default true,
  add column marketing_email boolean not null default false,
  add column marketing_at timestamptz;

alter table waitlist add column unsubscribed_at timestamptz;

-- Email campaigns the admin sends: to the waitlist, or to people who opted in to marketing.
create table campaigns (
  id          uuid primary key default gen_random_uuid(),
  subject     text not null check (length(subject) between 3 and 150),
  body        text not null check (length(body) between 10 and 8000),
  audience    text not null check (audience in ('waitlist', 'waitlist_parents', 'waitlist_learners', 'waitlist_schools', 'parents', 'adults', 'teachers', 'school_admins', 'all_opted_in')),
  status      text not null default 'draft' check (status in ('draft', 'sending', 'sent')),
  recipients  int not null default 0,
  created_by  uuid references users (id) on delete set null,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
alter table outbox add column campaign_id uuid references campaigns (id) on delete set null;
create unique index outbox_campaign_once on outbox (campaign_id, lower(to_addr)) where campaign_id is not null and to_addr <> '';
