-- School invoices: issued by a platform admin from the number of active learners in a school's classes.
-- The price per learner is chosen by the founder on each invoice. Payment is recorded by hand.
create sequence school_invoice_seq start 1;
create table school_invoices (
  id               uuid primary key default gen_random_uuid(),
  number           text not null unique,
  school_id        uuid not null references schools (id),
  period_start     date not null,
  period_end       date not null check (period_end >= period_start),
  learners         integer not null check (learners >= 0),
  unit_price_minor integer not null check (unit_price_minor >= 0),
  amount_minor     integer not null check (amount_minor >= 0),
  currency         text not null default 'GHS' check (length(currency) = 3),
  status           text not null default 'issued' check (status in ('issued', 'paid', 'void')),
  note             text,
  issued_by        uuid not null references users (id),
  issued_at        timestamptz not null default now(),
  paid_at          timestamptz,
  paid_note        text
);
create index school_invoices_school_idx on school_invoices (school_id, issued_at desc);
