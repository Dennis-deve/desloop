import {
  PASSWORD,
  TestApp,
  createChild,
  createTestApp,
  http,
  loginStudent,
  registerParent,
  resetDb,
  studentFixture,
} from './helpers';

describe('children and roles', () => {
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

  it('lets a parent create a child who can then sign in with a username', async () => {
    const parent = await registerParent(t.baseUrl);
    const child = await createChild(t.baseUrl, parent.accessToken, 'Amina_K', 'sunshine1');
    expect(child.username).toBe('amina_k');

    const student = await loginStudent(t.baseUrl, 'AMINA_K', 'sunshine1');
    expect(student.user).toMatchObject({ role: 'student', displayName: 'Amina' });

    const me = await http(t.baseUrl, 'GET', '/auth/me', { token: student.accessToken });
    expect(me.body).toMatchObject({ username: 'amina_k', ageBand: '7-12', role: 'student' });
    expect(me.body.email).toBeNull();
  });

  it('stores only an age band for the child, no date of birth or contact details', async () => {
    const parent = await registerParent(t.baseUrl);
    await createChild(t.baseUrl, parent.accessToken);
    const { rows } = await t.db.query(`select * from users where role = 'student'`);
    expect(Object.keys(rows[0])).not.toEqual(expect.arrayContaining(['date_of_birth', 'phone']));
    expect(rows[0]).toMatchObject({ age_band: '7-12', email: null, created_by: parent.user.id });
  });

  it('rejects duplicate and malformed usernames', async () => {
    const parent = await registerParent(t.baseUrl);
    await createChild(t.baseUrl, parent.accessToken, 'taken_name');
    const dup = await http(t.baseUrl, 'POST', '/children', {
      token: parent.accessToken,
      body: { displayName: 'B', username: 'TAKEN_NAME', password: 'sunshine1', ageBand: '7-12' },
    });
    expect(dup.status).toBe(409);

    for (const username of ['ab', 'has space', 'bad!chars', 'x'.repeat(31)]) {
      const res = await http(t.baseUrl, 'POST', '/children', {
        token: parent.accessToken,
        body: { displayName: 'B', username, password: 'sunshine1', ageBand: '7-12' },
      });
      expect(res.status).toBe(400);
    }
  });

  it('keeps students and unauthenticated callers out of parent routes', async () => {
    const { student } = await studentFixture(t.baseUrl);
    const body = { displayName: 'X', username: 'sneaky', password: 'sunshine1', ageBand: '7-12' };
    expect((await http(t.baseUrl, 'POST', '/children', { token: student.accessToken, body })).status).toBe(403);
    expect((await http(t.baseUrl, 'GET', '/children', { token: student.accessToken })).status).toBe(403);
    expect((await http(t.baseUrl, 'POST', '/children', { body })).status).toBe(401);
  });

  it('keeps parents out of student sync routes', async () => {
    const parent = await registerParent(t.baseUrl);
    const res = await http(t.baseUrl, 'GET', '/sync/pull', { token: parent.accessToken });
    expect(res.status).toBe(403);
  });

  it('lists only the signed-in parent’s own children', async () => {
    const a = await registerParent(t.baseUrl, 'a@example.com');
    const b = await registerParent(t.baseUrl, 'b@example.com');
    await createChild(t.baseUrl, a.accessToken, 'child_of_a');
    await createChild(t.baseUrl, b.accessToken, 'child_of_b');

    const list = await http(t.baseUrl, 'GET', '/children', { token: a.accessToken });
    expect(list.body.map((c: any) => c.username)).toEqual(['child_of_a']);
  });

  describe('password reset', () => {
    it('lets the parent reset, signs the child out everywhere and invalidates the old password', async () => {
      const { parent, child, student } = await studentFixture(t.baseUrl);
      const res = await http(t.baseUrl, 'POST', `/children/${child.id}/password`, {
        token: parent.accessToken,
        body: { password: 'new-secret-1' },
      });
      expect(res.status).toBe(204);

      const refresh = await http(t.baseUrl, 'POST', '/auth/refresh', { body: { refreshToken: student.refreshToken } });
      expect(refresh.status).toBe(401);

      const old = await http(t.baseUrl, 'POST', '/auth/login', {
        body: { identifier: child.username, password: child.password },
      });
      expect(old.status).toBe(401);
      await expect(loginStudent(t.baseUrl, child.username, 'new-secret-1')).resolves.toBeDefined();
    });

    it('does not let another parent reset someone else’s child', async () => {
      const { child } = await studentFixture(t.baseUrl, 'owner@example.com', 'owned_child');
      const stranger = await registerParent(t.baseUrl, 'stranger@example.com');
      const res = await http(t.baseUrl, 'POST', `/children/${child.id}/password`, {
        token: stranger.accessToken,
        body: { password: 'hijacked-1' },
      });
      expect(res.status).toBe(404);
      await expect(loginStudent(t.baseUrl, child.username, child.password)).resolves.toBeDefined();
    });

    it('rejects a malformed child id', async () => {
      const parent = await registerParent(t.baseUrl);
      const res = await http(t.baseUrl, 'POST', '/children/not-a-uuid/password', {
        token: parent.accessToken,
        body: { password: 'new-secret-1' },
      });
      expect(res.status).toBe(400);
    });
  });

  it('writes audit entries for child creation and password reset', async () => {
    const { parent, child } = await studentFixture(t.baseUrl);
    await http(t.baseUrl, 'POST', `/children/${child.id}/password`, {
      token: parent.accessToken,
      body: { password: PASSWORD },
    });
    const { rows } = await t.db.query(`select action, actor_id from audit_log where action like 'child.%' order by id`);
    expect(rows.map((r) => r.action)).toEqual(['child.created', 'child.password_reset']);
    expect(rows.every((r) => r.actor_id === parent.user.id)).toBe(true);
  });
});
