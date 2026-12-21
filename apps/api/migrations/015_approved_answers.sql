-- Answers a person at desloop wrote or approved. The AI mentor searches these like lesson text. No learner data is ever stored here.
create table approved_answers (
  id         uuid primary key default gen_random_uuid(),
  question   text not null check (char_length(question) between 5 and 300),
  answer     text not null check (char_length(answer) between 10 and 1500),
  age_band   text check (age_band in ('7-12', '13-17', 'adult')),
  active     boolean not null default true,
  created_by uuid references users (id),
  created_at timestamptz not null default now()
);
