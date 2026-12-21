-- Adult learners: self-registered student accounts with age band 'adult' (18 or older, confirmed at sign-up).
alter table users drop constraint if exists users_age_band_check;
alter table users add constraint users_age_band_check check (age_band in ('7-12', '13-17', 'adult'));
