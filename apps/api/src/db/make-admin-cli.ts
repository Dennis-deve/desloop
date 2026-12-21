import { Pool } from 'pg';

/**
 * Promotes an existing account to platform_admin (the content studio). Run once, on purpose:
 *   DATABASE_URL=... npm run make-admin -w @desloop/api -- you@example.com
 * Children's accounts cannot be promoted.
 */
async function main() {
  const url = process.env.DATABASE_URL;
  const email = process.argv[2]?.trim().toLowerCase();
  if (!url) throw new Error('DATABASE_URL is required');
  if (!email) throw new Error('Usage: make-admin <email>');
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const { rows } = await pool.query(
      `update users set role = 'platform_admin' where lower(email) = $1 and role <> 'student' and status = 'active' returning id`,
      [email],
    );
    if (!rows[0]) throw new Error('No active non-student account with that email. Register it in the app first.');
    await pool.query(`insert into audit_log (actor_id, action, entity, entity_id, meta) values (null, 'admin.promote', 'user', $1, '{}')`, [rows[0].id]);
    console.log(`${email} is now a platform admin. Sign out and in again.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
