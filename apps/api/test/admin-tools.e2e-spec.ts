import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture } from './helpers';

describe('admin tools', () => {
  let t: TestApp; let admin: string; let adminId: string;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    adminId = a.user.id;
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [adminId]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
  });

  it('is for platform admins only', async () => {
    const { parent } = await studentFixture(t.baseUrl);
    for (const p of ['/admin/users', '/admin/audit', '/admin/announcements', '/admin/health', '/admin/audit.csv']) {
      expect((await call('GET', p, parent.accessToken)).status).toBe(403);
      expect((await call('GET', p)).status).toBe(401);
    }
  });

  it('finds people, shows a profile, and pauses, unlocks and signs out an account, all audited', async () => {
    const { parent, student } = await studentFixture(t.baseUrl);
    const sid = student.user.id;
    const found = (await call('GET', `/admin/users?q=${encodeURIComponent('%')}`, admin)).body;
    expect(found.total).toBe(0); // % is a plain character, not a wildcard
    const list = (await call('GET', '/admin/users?role=parent', admin)).body;
    expect(list.users.map((u: any) => u.id)).toContain(parent.user.id);
    const prof = (await call('GET', `/admin/users/${sid}`, admin)).body;
    expect(prof.parents.map((p: any) => p.id)).toEqual([parent.user.id]);
    expect(prof.activeSessions).toBeGreaterThan(0);

    expect((await call('POST', `/admin/users/${sid}/disable`, admin, { reason: 'x' })).status).toBe(400); // a real reason is needed
    expect((await call('POST', `/admin/users/${sid}/disable`, admin, { reason: 'Parent asked us to pause it' })).status).toBe(200);
    const row = (await t.db.query('select status from users where id = $1', [sid])).rows[0];
    expect(row.status).toBe('disabled');
    expect((await t.db.query('select count(*)::int n from refresh_tokens where user_id = $1 and revoked_at is null', [sid])).rows[0].n).toBe(0);
    expect((await call('POST', `/admin/users/${sid}/enable`, admin)).status).toBe(200);

    await t.db.query(`update users set failed_logins = 7, locked_until = now() + interval '1 hour' where id = $1`, [sid]);
    expect((await call('POST', `/admin/users/${sid}/unlock`, admin)).status).toBe(200);
    expect((await t.db.query('select failed_logins, locked_until from users where id = $1', [sid])).rows[0]).toEqual({ failed_logins: 0, locked_until: null });
    expect((await call('POST', `/admin/users/${parent.user.id}/signout`, admin)).body.ok).toBe(true);

    const actions = (await t.db.query(`select action from audit_log where action like 'admin.user.%' order by id`)).rows.map((r: any) => r.action);
    expect(actions).toEqual(['admin.user.disable', 'admin.user.enable', 'admin.user.unlock', 'admin.user.signout']);
  });

  it('never lets an admin lock themselves or another admin out', async () => {
    expect((await call('POST', `/admin/users/${adminId}/disable`, admin, { reason: 'testing it' })).status).toBe(403);
    const b = await registerParent(t.baseUrl, 'second@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [b.user.id]);
    expect((await call('POST', `/admin/users/${b.user.id}/disable`, admin, { reason: 'testing it' })).status).toBe(403);
    expect((await call('POST', `/admin/users/${b.user.id}/grant-access`, admin, { days: 5, reason: 'testing it' })).status).toBe(403);
  });

  it('gives and takes back free access, but never touches a paid subscription', async () => {
    const { parent } = await studentFixture(t.baseUrl);
    const pid = parent.user.id;
    const g = await call('POST', `/admin/users/${pid}/grant-access`, admin, { days: 30, reason: 'Pilot school family' });
    expect(g.status).toBe(200); expect(g.body.planId).toBe('complimentary');
    expect((await call('GET', `/admin/users/${pid}`, admin)).body.subscription.active).toBe(true);
    expect((await call('POST', `/admin/users/${pid}/grant-access`, admin, { days: 400, reason: 'too long' })).status).toBe(400);
    expect((await call('POST', `/admin/users/${pid}/revoke-access`, admin, { reason: 'Pilot ended' })).status).toBe(200);
    expect((await call('GET', `/admin/users/${pid}`, admin)).body.subscription.active).toBe(false);
    await t.db.query(`update subscriptions set plan_id = 'family', current_period_end = now() + interval '20 days' where parent_id = $1`, [pid]);
    expect((await call('POST', `/admin/users/${pid}/revoke-access`, admin, { reason: 'Pilot ended' })).status).toBe(409);
    expect((await call('POST', `/admin/users/${pid}/grant-access`, admin, { days: 10, reason: 'Thank you gift' })).body.planId).toBe('family'); // keeps their paid plan name
  });

  it('children cannot be given access directly; the parent covers them', async () => {
    const { student } = await studentFixture(t.baseUrl);
    expect((await call('POST', `/admin/users/${student.user.id}/grant-access`, admin, { days: 5, reason: 'Gift to child' })).status).toBe(400);
  });

  it('shows the audit trail with filters and a CSV that cannot run formulas', async () => {
    await t.db.query(`insert into audit_log (actor_id, action, entity, entity_id, meta) values ($1, 'test.formula', 'thing', 'x1', $2)`, [adminId, JSON.stringify({ note: '=HYPERLINK("http://evil")' })]);
    const all = (await call('GET', '/admin/audit?limit=5', admin)).body;
    expect(all.total).toBeGreaterThan(0); expect(all.entries.length).toBeLessThanOrEqual(5);
    const some = (await call('GET', '/admin/audit?action=formula&entity=thing', admin)).body;
    expect(some.entries.map((e: any) => e.action)).toEqual(['test.formula']);
    expect((await call('GET', '/admin/audit?actor=not-a-uuid', admin)).status).toBe(200); // bad filters are ignored, never an error or injection
    const csv = await fetch(`${t.baseUrl}/admin/audit.csv?action=formula`, { headers: { authorization: `Bearer ${admin}` } });
    expect(csv.headers.get('content-type')).toContain('text/csv');
    const text = await csv.text();
    expect(text).toContain('test.formula');
    expect(text.split('\r\n').slice(1).every((l) => !/(^|,)"[=+\-@]/.test(l))).toBe(true);
    expect((await t.db.query(`select count(*)::int n from audit_log where action = 'admin.audit.export'`)).rows[0].n).toBe(1); // exporting is itself recorded
  });

  it('posts announcements for the right people, and ends them', async () => {
    const { parent, student } = await studentFixture(t.baseUrl);
    expect((await call('POST', '/admin/announcements', admin, { title: 'x' })).status).toBe(400);
    const a = await call('POST', '/admin/announcements', admin, { title: 'Parents meeting', body: 'Saturday 10am', level: 'info', audience: 'parents', notify: true });
    expect(a.status).toBe(201); expect(a.body.notified).toBeGreaterThanOrEqual(1);
    await call('POST', '/admin/announcements', admin, { title: 'Back at 3pm', level: 'maintenance', audience: 'all' });
    await call('POST', '/admin/announcements', admin, { title: 'Past notice', endsAt: new Date(Date.now() - 1000).toISOString(), startsAt: new Date(Date.now() - 9000).toISOString() });
    expect((await call('POST', '/admin/announcements', admin, { title: 'Bad times', startsAt: new Date(Date.now() + 9000).toISOString(), endsAt: new Date().toISOString() })).status).toBe(400);

    expect((await call('GET', '/announcements/active')).body.announcements.map((x: any) => x.title)).toEqual(['Back at 3pm']);
    expect((await call('GET', '/announcements/mine', parent.accessToken)).body.announcements.map((x: any) => x.title)).toEqual(['Back at 3pm', 'Parents meeting']);
    expect((await call('GET', '/announcements/mine', student.accessToken)).body.announcements.map((x: any) => x.title)).toEqual(['Back at 3pm']);
    expect((await t.db.query(`select count(*)::int n from notifications where kind = 'announcement' and user_id = $1`, [parent.user.id])).rows[0].n).toBe(1);

    expect((await call('PUT', `/admin/announcements/${a.body.id}`, admin, { active: false })).status).toBe(200);
    expect((await call('GET', '/announcements/mine', parent.accessToken)).body.announcements.map((x: any) => x.title)).toEqual(['Back at 3pm']);
    const listed = (await call('GET', '/admin/announcements', admin)).body;
    expect(listed.find((x: any) => x.title === 'Past notice').live).toBe(false);
  });

  it('reports platform health and what needs attention', async () => {
    const h = (await call('GET', '/admin/health', admin)).body;
    expect(h.database.ok).toBe(true); expect(h.database.pingMs).toBeGreaterThanOrEqual(0);
    expect(h.ai.configured).toEqual(expect.any(Boolean));
    expect(h.attention).toEqual(expect.objectContaining({ lockedAccounts: expect.any(Number), openSafeguarding: expect.any(Number) }));
    expect(h.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});
