-- Schools can create learner accounts for their own pupils when they hold the parents' consent.
-- The basis is recorded on the class membership; a parent can still claim the account later with the claim code.
alter table users add column managed_by_school uuid references schools (id);
alter table users add column claim_code text;
create unique index users_claim_code_key on users (claim_code) where claim_code is not null;
alter table class_students add column consent_basis text not null default 'parent' check (consent_basis in ('parent', 'school'));
