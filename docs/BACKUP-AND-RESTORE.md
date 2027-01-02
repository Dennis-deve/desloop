# Backups and restore

## What you get
- **Every day at about 02:17 UTC** GitHub runs `.github/workflows/backup.yml`. It copies the whole production database, **encrypts it** (AES-256, with your passphrase), keeps it for **90 days** as a private artifact of the workflow run, and **proves the copy works** by restoring it into a throwaway database and counting the tables and users. If any step fails, the run is red and GitHub emails you.
- Neon also keeps its own short history you can rewind to (look at Project → Restore in Neon for your plan's window). Use that for "I broke something an hour ago". Use these daily copies for "Neon is gone" or "I need last week".

## One-time setup (10 minutes)
1. In Neon, copy the **direct** (not pooled) connection string.
2. In GitHub: repository → **Settings → Secrets and variables → Actions → New repository secret**. Add:
   - `DATABASE_URL`: that connection string.
   - `BACKUP_PASSPHRASE`: a long random phrase (for example 6 unrelated words). **Also store it somewhere outside GitHub** (a password manager and a paper copy). Without it the backups cannot be opened, and nobody, including us, can recover it.
3. **Actions → backup → Run workflow** once. Open the run and check the *Restore test* step says `Restored OK: N users, M tables`.
4. Never put either value in the repository, in chat or in a screenshot.

## Restoring (if the database is lost or damaged)
1. In GitHub → **Actions → backup**, open the newest green run and download its artifact (a zip containing `desloop-<date>.dump.gpg`).
2. Create a **new empty Neon database** (do not restore over a damaged one).
3. On a computer with PostgreSQL 16 tools and gpg:
   ```
   gpg --decrypt -o restored.dump desloop-<date>.dump.gpg      # asks for the passphrase
   pg_restore --no-owner --no-privileges -d "<new Neon direct connection string>" restored.dump
   ```
4. In Render, change `DATABASE_URL` on `desloop-api` to the new database and redeploy. The app runs any missing migrations on start.
5. **Delete again what people asked to have deleted.** The backup still holds anyone whose account was removed after it was made. In Admin → People → deletion requests, repeat every request completed since the backup date, and anonymise accounts that were deleted by hand. This is what the privacy policy promises.
6. Delete `restored.dump` from your computer when done.
7. Tell affected people if the outage lost recent data (learning progress synced from their devices will refill on their next sync, because the apps keep their own copy).

## Practise it
Once every three months, do steps 1 to 3 into a scratch Neon database and check you can sign in to a test copy. A backup nobody has restored is a hope, not a backup.

## Limits to know
- The daily copy means you can lose up to about a day of data. Neon's own rewind covers the recent hours.
- GitHub keeps artifacts 90 days and only while the repository exists and Actions is enabled. If the repository is private and your GitHub plan has limited storage, older copies may be removed earlier; check **Settings → Billing** if runs fail with a storage message.
- Scheduled workflows pause after 60 days with no repository activity. You will get an email from GitHub when that happens; re-enable the workflow.
- The copies contain personal data (they are encrypted, but treat the passphrase like the keys to the building). Limit who can read this repository's secrets.
- Only the database is backed up. Secrets live in Render and must be saved separately in your password manager.
