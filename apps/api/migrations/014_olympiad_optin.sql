-- An adult can choose to appear (by display name) on an adult olympiad leaderboard. Off unless they switch it on.
alter table notify_prefs add column leaderboard boolean not null default false;
