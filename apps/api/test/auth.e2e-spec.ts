import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb } from './helpers';

describe('auth', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDb(t.db);
  });

  const post = (path: string, body: unknown, token?: string) => http(t.baseUrl, 'POST', path, { body, token });

  it('reports health', async () => {
    const res = await http(t.baseUrl, 'GET', '/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  describe('register', () => {
    it('creates a parent, returns tokens and stores a hash, not the password', async () => {
      const res = await post('/auth/register', {
        email: 'Parent@Example.com', username: 'Grace_P', phone: '024 123 4567',
        password: PASSWORD,
        displayName: 'Grace',
        role: 'parent',
      });
      expect(res.status).toBe(201);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.refreshToken.length).toBeGreaterThan(40);
      expect(res.body.user).toMatchObject({ role: 'parent', displayName: 'Grace' });

      const { rows } = await t.db.query('select email, username, phone, phone_verified_at, password_hash from users');
      expect(rows).toHaveLength(1);
      expect(rows[0].email).toBe('parent@example.com');
      expect(rows[0]).toMatchObject({ username: 'grace_p', phone: '+233241234567', phone_verified_at: null }); // typed in any style, stored one way, not confirmed yet
      expect(rows[0].password_hash).toMatch(/^scrypt\$/);
      expect(rows[0].password_hash).not.toContain(PASSWORD);
    });

    it('lets an adult sign up as a learner only after confirming they are 18 or older', async () => {
      const body = { email: 'Adult@Example.com', username: 'kojo.a', phone: '+233 20 765 4321', password: PASSWORD, displayName: 'Kojo', role: 'adult_learner' };
      expect((await post('/auth/register', body)).status).toBe(400);
      expect((await post('/auth/register', { ...body, confirmAdult: false })).status).toBe(400);
      const ok = await post('/auth/register', { ...body, confirmAdult: true });
      expect(ok.status).toBe(201);
      expect(ok.body.user).toMatchObject({ role: 'student', displayName: 'Kojo' });
      const { rows } = await t.db.query('select role, email, username, age_band from users');
      expect(rows[0]).toMatchObject({ role: 'student', email: 'adult@example.com', username: 'kojo.a', age_band: 'adult' });
      // can sign in by email and sees their band
      const login = await post('/auth/login', { identifier: 'adult@example.com', password: PASSWORD });
      expect(login.status).toBe(200);
      const me = await http(t.baseUrl, 'GET', '/auth/me', { token: login.body.accessToken });
      expect(me.body).toMatchObject({ role: 'student', ageBand: 'adult' });
      // a child account can never be created this way
      expect((await post('/auth/register', { ...body, email: 'x@example.com', role: 'student', confirmAdult: true })).status).toBe(400);
    });

    it.each([
      ['a short password', { password: 'short' }],
      ['an invalid email', { email: 'not-an-email' }],
      ['a student role', { role: 'student' }],
      ['an admin role', { role: 'platform_admin' }],
      ['a missing name', { displayName: '' }],
    ])('rejects %s', async (_label, override) => {
      const res = await post('/auth/register', {
        email: 'a@example.com',
        password: PASSWORD,
        displayName: 'A',
        role: 'parent',
        ...override,
      });
      expect(res.status).toBe(400);
    });

    it('rejects a duplicate email regardless of case', async () => {
      await registerParent(t.baseUrl, 'dup@example.com');
      const res = await post('/auth/register', {
        email: 'DUP@example.com', username: 'dup.other', phone: '+233200009999',
        password: PASSWORD,
        displayName: 'Other',
        role: 'teacher',
      });
      expect(res.status).toBe(409);
    });
  });

  describe('login', () => {
    it('signs in with email and returns the profile on /auth/me', async () => {
      await registerParent(t.baseUrl, 'me@example.com');
      const login = await post('/auth/login', { identifier: 'ME@example.com', password: PASSWORD });
      expect(login.status).toBe(200);
      const me = await http(t.baseUrl, 'GET', '/auth/me', { token: login.body.accessToken });
      expect(me.status).toBe(200);
      expect(me.body).toMatchObject({ email: 'me@example.com', role: 'parent', displayName: 'Test Parent' });
    });

    it('gives the same answer for a wrong password and an unknown account', async () => {
      await registerParent(t.baseUrl, 'known@example.com');
      const wrong = await post('/auth/login', { identifier: 'known@example.com', password: 'nope-nope-nope' });
      const unknown = await post('/auth/login', { identifier: 'ghost@example.com', password: 'nope-nope-nope' });
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.body.message).toEqual(unknown.body.message);
    });

    it('locks the account after 5 failures, then allows sign-in once the lock expires', async () => {
      await registerParent(t.baseUrl, 'lock@example.com');
      for (let i = 0; i < 5; i++) {
        const res = await post('/auth/login', { identifier: 'lock@example.com', password: 'wrong-wrong-wrong' });
        expect(res.status).toBe(401);
      }
      // Even the right password is refused while locked.
      const locked = await post('/auth/login', { identifier: 'lock@example.com', password: PASSWORD });
      expect(locked.status).toBe(429);

      await t.db.query(`update users set locked_until = now() - interval '1 minute' where email = 'lock@example.com'`);
      const ok = await post('/auth/login', { identifier: 'lock@example.com', password: PASSWORD });
      expect(ok.status).toBe(200);
      const { rows } = await t.db.query(`select failed_logins, locked_until from users where email = 'lock@example.com'`);
      expect(rows[0]).toMatchObject({ failed_logins: 0, locked_until: null });
    });

    it('does not re-lock immediately after a lock expires and one more miss happens', async () => {
      await registerParent(t.baseUrl, 'relock@example.com');
      for (let i = 0; i < 5; i++) {
        await post('/auth/login', { identifier: 'relock@example.com', password: 'wrong-wrong-wrong' });
      }
      await t.db.query(`update users set locked_until = now() - interval '1 minute' where email = 'relock@example.com'`);
      const miss = await post('/auth/login', { identifier: 'relock@example.com', password: 'wrong-wrong-wrong' });
      expect(miss.status).toBe(401);
      const ok = await post('/auth/login', { identifier: 'relock@example.com', password: PASSWORD });
      expect(ok.status).toBe(200);
    });
  });

  describe('tokens', () => {
    it('rejects requests without a token or with a bad one', async () => {
      expect((await http(t.baseUrl, 'GET', '/auth/me')).status).toBe(401);
      expect((await http(t.baseUrl, 'GET', '/auth/me', { token: 'garbage' })).status).toBe(401);
    });

    it('does not accept a refresh token as an access token', async () => {
      const parent = await registerParent(t.baseUrl);
      expect((await http(t.baseUrl, 'GET', '/auth/me', { token: parent.refreshToken })).status).toBe(401);
    });

    it('rotates the refresh token on each use', async () => {
      const parent = await registerParent(t.baseUrl);
      const next = await post('/auth/refresh', { refreshToken: parent.refreshToken });
      expect(next.status).toBe(200);
      expect(next.body.refreshToken).not.toEqual(parent.refreshToken);
      const me = await http(t.baseUrl, 'GET', '/auth/me', { token: next.body.accessToken });
      expect(me.status).toBe(200);
    });

    it('revokes the whole family when an old refresh token is replayed', async () => {
      const parent = await registerParent(t.baseUrl);
      const next = await post('/auth/refresh', { refreshToken: parent.refreshToken });
      expect(next.status).toBe(200);

      const replay = await post('/auth/refresh', { refreshToken: parent.refreshToken });
      expect(replay.status).toBe(401);

      // The newer token from the same family no longer works either.
      const afterReplay = await post('/auth/refresh', { refreshToken: next.body.refreshToken });
      expect(afterReplay.status).toBe(401);

      // Both attempts used a revoked token, and each is logged.
      const { rows } = await t.db.query(`select 1 from audit_log where action = 'auth.refresh_reuse_detected'`);
      expect(rows).toHaveLength(2);
    });

    it('rejects an unknown refresh token', async () => {
      const res = await post('/auth/refresh', { refreshToken: 'x'.repeat(64) });
      expect(res.status).toBe(401);
    });

    it('logout revokes the refresh token', async () => {
      const parent = await registerParent(t.baseUrl);
      const out = await post('/auth/logout', { refreshToken: parent.refreshToken });
      expect(out.status).toBe(204);
      const res = await post('/auth/refresh', { refreshToken: parent.refreshToken });
      expect(res.status).toBe(401);
    });
  });

  describe('audit log', () => {
    it('records sign-ups, sign-ins and failures without storing passwords', async () => {
      await registerParent(t.baseUrl, 'audit@example.com');
      await post('/auth/login', { identifier: 'audit@example.com', password: PASSWORD });
      await post('/auth/login', { identifier: 'audit@example.com', password: 'wrong-wrong-wrong' });

      const { rows } = await t.db.query('select action, meta from audit_log order by id');
      expect(rows.map((r) => r.action)).toEqual(['auth.register', 'auth.login', 'auth.login_failed']);
      expect(JSON.stringify(rows)).not.toContain(PASSWORD);
      expect(JSON.stringify(rows)).not.toContain('wrong-wrong-wrong');
    });

    it('cannot be edited or deleted', async () => {
      await registerParent(t.baseUrl);
      await expect(t.db.query(`update audit_log set action = 'x'`)).rejects.toThrow(/append-only/);
      await expect(t.db.query('delete from audit_log')).rejects.toThrow(/append-only/);
    });
  });
});
