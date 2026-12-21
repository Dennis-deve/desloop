-- Course path: a fixed order for children, a chosen order (one at a time) for adults, the first course free.
create table courses (
  id        text primary key check (id ~ '^[a-z0-9-]+$'),
  title     text not null,
  summary   text not null default '',
  position  integer not null,
  audience  text not null default 'all' check (audience in ('kids', 'adult', 'all')),
  free      boolean not null default false,
  weeks     integer not null default 4 check (weeks between 1 and 52),
  active    boolean not null default true
);
insert into courses (id, title, summary, position, audience, free, weeks)
values ('web-start', 'Web start: your first pages', 'Build and style your first web pages and make them do something. The first course is free.', 1, 'all', true, 4);

-- An adult chooses the order they will study courses in.
create table learning_plans (
  user_id     uuid primary key references users (id) on delete cascade,
  course_ids  text[] not null default '{}',
  updated_at  timestamptz not null default now()
);
