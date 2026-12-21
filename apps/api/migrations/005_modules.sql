-- Which branches of the platform are switched on. A missing row means "use the default in the registry".
create table module_settings (
  key         text primary key check (key ~ '^[a-z0-9-]+$'),
  enabled     boolean not null,
  updated_by  uuid references users (id),
  updated_at  timestamptz not null default now()
);
