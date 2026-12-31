import { PASSWORD, TestApp, createChild, createTestApp, http, loginStudent, nowIso, registerParent, resetDb, uuid , contactFor } from './helpers';

describe('schools, classes and consent', () => {
  let t: TestApp;
  beforeAll(async () => { process.env.CORS_ORIGINS = 'https://app.example.test'; t = await createTestApp(); });
  afterAll(async () => { await t.close(); delete process.env.CORS_ORIGINS; });
  beforeEach(async () => { await resetDb(t.db); await t.db.query('truncate schools restart identity cascade'); });

  const register = async (email: string, role: 'teacher' | 'school_admin', name: string = role) => {
    const r = await http(t.baseUrl, 'POST', '/auth/register', { body: { email, ...contactFor(email), password: PASSWORD, displayName: name, role } });
    expect(r.status).toBe(201);
    return r.body.accessToken as string;
  };

  /** admin + school + teacher in it + one class */
  async function setup() {
    const admin = await register('admin@school.test', 'school_admin', 'Head Teacher');
    const teacher = await register('teacher@school.test', 'teacher', 'Mr Mensah');
    const school = (await http(t.baseUrl, 'POST', '/schools', { token: admin, body: { name: 'Sunrise Academy' } })).body; await t.db.query("update schools set status = 'approved'");
    const add = await http(t.baseUrl, 'POST', `/schools/${school.id}/teachers`, { token: admin, body: { email: 'teacher@school.test' } });
    expect(add.status).toBe(200);
    const cls = (await http(t.baseUrl, 'POST', '/classes', { token: teacher, body: { schoolId: school.id, name: 'Basic 6 Coding' } })).body;
    return { admin, teacher, school, cls };
  }

  async function family(email = 'parent@example.com', username = 'amina_k') {
    const parent = await registerParent(t.baseUrl, email);
    const child = await createChild(t.baseUrl, parent.accessToken, username);
    const student = await loginStudent(t.baseUrl, child.username, child.password);
    return { parent: parent.accessToken, child, student: student.accessToken };
  }

  const finishLesson = (token: string) =>
    http(t.baseUrl, 'POST', '/sync/push', {
      token,
      body: { deviceId: 'd1', changes: [
        { changeId: uuid(), entity: 'lesson_progress', op: 'upsert', id: uuid(), clientUpdatedAt: nowIso(), data: { lessonId: 'html-intro', furthestStep: 5, completed: true } },
        { changeId: uuid(), entity: 'quiz_attempt', op: 'upsert', id: uuid(), clientUpdatedAt: nowIso(), data: { quizId: 'html-intro:2', score: 80, answers: ['a'], attemptedAt: nowIso() } },
      ] },
    });

  it('lets an admin create a school and add a registered teacher, and nobody else', async () => {
    const { admin, school } = await setup();
    const other = await register('admin2@school.test', 'school_admin');
    expect((await http(t.baseUrl, 'POST', `/schools/${school.id}/teachers`, { token: other, body: { email: 'teacher@school.test' } })).status).toBe(404);
    expect((await http(t.baseUrl, 'POST', `/schools/${school.id}/teachers`, { token: admin, body: { email: 'ghost@school.test' } })).status).toBe(404);
    expect((await http(t.baseUrl, 'GET', `/schools/${school.id}/overview`, { token: other })).status).toBe(404);
  });

  it('only lets a member teacher make a class, and gives it a readable code', async () => {
    const { school, cls } = await setup();
    expect(cls.joinCode).toMatch(/^[A-Z2-9]{8}$/);
    const outsider = await register('out@school.test', 'teacher');
    expect((await http(t.baseUrl, 'POST', '/classes', { token: outsider, body: { schoolId: school.id, name: 'Sneaky' } })).status).toBe(404);
  });

  it('shows a parent who runs the class before they agree, and marks unverified schools', async () => {
    const { cls } = await setup();
    const f = await family();
    const r = await http(t.baseUrl, 'GET', `/classes-preview?code=${cls.joinCode.toLowerCase()}`, { token: f.parent });
    expect(r.body).toEqual({ className: 'Basic 6 Coding', schoolName: 'Sunrise Academy', schoolVerified: false, teacherName: 'Mr Mensah' });
    expect((await http(t.baseUrl, 'GET', '/classes-preview?code=AAAAAAAA', { token: f.parent })).status).toBe(404);
  });

  it('shows the teacher a child only after the parent joins, with progress but no login details', async () => {
    const { teacher, cls } = await setup();
    const f = await family();
    await finishLesson(f.student);

    const before = await http(t.baseUrl, 'GET', `/classes/${cls.id}/progress`, { token: teacher });
    expect(before.body.students).toEqual([]);

    const join = await http(t.baseUrl, 'POST', `/children/${f.child.id}/classes`, { token: f.parent, body: { code: cls.joinCode } });
    expect(join.status).toBe(200);

    const after = await http(t.baseUrl, 'GET', `/classes/${cls.id}/progress`, { token: teacher });
    expect(after.body.students).toHaveLength(1);
    expect(after.body.students[0]).toMatchObject({ displayName: 'Amina', lessonsCompleted: 1, totalLessons: 3, quizAttempts: 1, quizAverage: 80 });
    const text = JSON.stringify(after.body);
    expect(text).not.toContain('amina_k');
    expect(text).not.toContain('parent@example.com');
    expect(after.body.students[0]).toMatchObject({ atRisk: false, riskReasons: [] }); // active today

    // A learner who goes quiet is flagged as a prompt to check in.
    for (const tb of ['lesson_progress', 'projects']) await t.db.query(`alter table ${tb} disable trigger ${tb}_bump`); // the sync trigger would reset updated_at
    await t.db.query(`update lesson_progress set updated_at = now() - interval '20 days'`);
    await t.db.query(`update projects set updated_at = now() - interval '20 days'`);
    await t.db.query(`update quiz_attempts set created_at = now() - interval '20 days'`);
    for (const tb of ['lesson_progress', 'projects']) await t.db.query(`alter table ${tb} enable trigger ${tb}_bump`);
    const quiet = await http(t.baseUrl, 'GET', `/classes/${cls.id}/progress`, { token: teacher });
    expect(quiet.body.students[0].atRisk).toBe(true);
    expect(quiet.body.students[0].riskReasons[0]).toMatch(/No activity for 20 days/);
  });

  it('lets a school admin add campuses and place classes on them, with counts only', async () => {
    const { admin, school, cls } = await setup();
    const a = await http(t.baseUrl, 'POST', `/schools/${school.id}/campuses`, { token: admin, body: { name: 'North campus' } });
    expect(a.status).toBe(201);
    expect((await http(t.baseUrl, 'POST', `/schools/${school.id}/campuses`, { token: admin, body: { name: 'North campus' } })).status).toBe(409);
    expect((await http(t.baseUrl, 'POST', `/schools/${school.id}/classes/${cls.id}/campus`, { token: admin, body: { campusId: a.body.id } })).status).toBe(200);
    const o = (await http(t.baseUrl, 'GET', `/schools/${school.id}/overview`, { token: admin })).body;
    expect(o.classes[0]).toMatchObject({ campus: 'North campus' });
    expect(o.campuses).toEqual([expect.objectContaining({ name: 'North campus', classes: 1, students: 0 })]);
    const other = await register('other-admin@school.test', 'school_admin');
    expect((await http(t.baseUrl, 'POST', `/schools/${school.id}/campuses`, { token: other, body: { name: 'Sneaky' } })).status).toBeGreaterThanOrEqual(403);
  });

  it('keeps a class private to its own teacher', async () => {
    const { cls } = await setup();
    const other = await register('t2@school.test', 'teacher');
    expect((await http(t.baseUrl, 'GET', `/classes/${cls.id}/progress`, { token: other })).status).toBe(404);
  });

  it('does not let a parent link a child that is not theirs', async () => {
    const { cls } = await setup();
    const mine = await family('a@example.com', 'amina_k');
    const theirs = await family('b@example.com', 'kofi_b');
    const r = await http(t.baseUrl, 'POST', `/children/${theirs.child.id}/classes`, { token: mine.parent, body: { code: cls.joinCode } });
    expect(r.status).toBe(404);
  });

  it('lets a parent withdraw consent and the teacher stops seeing the child at once', async () => {
    const { teacher, cls } = await setup();
    const f = await family();
    await http(t.baseUrl, 'POST', `/children/${f.child.id}/classes`, { token: f.parent, body: { code: cls.joinCode } });
    const out = await http(t.baseUrl, 'DELETE', `/children/${f.child.id}/classes/${cls.id}`, { token: f.parent });
    expect(out.status).toBe(204);
    const after = await http(t.baseUrl, 'GET', `/classes/${cls.id}/progress`, { token: teacher });
    expect(after.body.students).toEqual([]);
  });

  it('lets a teacher remove a student and archive a class so the code stops working', async () => {
    const { teacher, cls } = await setup();
    const f = await family();
    await http(t.baseUrl, 'POST', `/children/${f.child.id}/classes`, { token: f.parent, body: { code: cls.joinCode } });
    expect((await http(t.baseUrl, 'DELETE', `/classes/${cls.id}/students/${f.child.id}`, { token: teacher })).status).toBe(204);
    await http(t.baseUrl, 'POST', `/classes/${cls.id}/archive`, { token: teacher, body: { archived: true } });
    expect((await http(t.baseUrl, 'GET', `/classes-preview?code=${cls.joinCode}`, { token: f.parent })).status).toBe(404);
  });

  it('records consent, withdrawal and every time a teacher views a class', async () => {
    const { teacher, cls } = await setup();
    const f = await family();
    await http(t.baseUrl, 'POST', `/children/${f.child.id}/classes`, { token: f.parent, body: { code: cls.joinCode } });
    await http(t.baseUrl, 'GET', `/classes/${cls.id}/progress`, { token: teacher });
    await http(t.baseUrl, 'DELETE', `/children/${f.child.id}/classes/${cls.id}`, { token: f.parent });
    const { rows } = await t.db.query(`select action from audit_log where action like 'class.%' order by id`);
    expect(rows.map((r: any) => r.action)).toEqual(['class.created', 'class.consent_given', 'class.progress_viewed', 'class.consent_withdrawn']);
  });

  it('gives a school admin counts only, never learner names', async () => {
    const { admin, school, cls } = await setup();
    const f = await family();
    await http(t.baseUrl, 'POST', `/children/${f.child.id}/classes`, { token: f.parent, body: { code: cls.joinCode } });
    const r = await http(t.baseUrl, 'GET', `/schools/${school.id}/overview`, { token: admin });
    expect(r.body.classes).toEqual([expect.objectContaining({ name: 'Basic 6 Coding', teacher: 'Mr Mensah', students: 1 })]);
    expect(JSON.stringify(r.body)).not.toContain('Amina');
  });

  it('gives a parent one overview with progress and classes, and honours a hidden-progress setting', async () => {
    const { cls } = await setup();
    const f = await family();
    await finishLesson(f.student);
    await http(t.baseUrl, 'POST', `/children/${f.child.id}/classes`, { token: f.parent, body: { code: cls.joinCode } });
    const r = await http(t.baseUrl, 'GET', '/parent/overview', { token: f.parent });
    expect(r.body).toHaveLength(1);
    expect(r.body[0]).toMatchObject({ displayName: 'Amina', progress: { lessonsCompleted: 1, totalLessons: 3 } });
    expect(r.body[0].classes).toEqual([expect.objectContaining({ className: 'Basic 6 Coding', school: 'Sunrise Academy' })]);

    await t.db.query(`update parent_students set permissions = '{"view_progress": false}'`);
    const hidden = await http(t.baseUrl, 'GET', '/parent/overview', { token: f.parent });
    expect(hidden.body[0].progress).toBeNull();
  });

  it('keeps each role to its own endpoints', async () => {
    const { teacher } = await setup();
    const f = await family();
    expect((await http(t.baseUrl, 'GET', '/classes', { token: f.student })).status).toBe(403);
    expect((await http(t.baseUrl, 'GET', '/classes', { token: f.parent })).status).toBe(403);
    expect((await http(t.baseUrl, 'GET', '/parent/overview', { token: teacher })).status).toBe(403);
    expect((await http(t.baseUrl, 'GET', '/classes')).status).toBe(401);
  });

  it('allows the web app to call DELETE across origins, and nobody else', async () => {
    const ok = await fetch(`${t.baseUrl}/children/${uuid()}/classes/${uuid()}`, {
      method: 'OPTIONS',
      headers: { origin: 'https://app.example.test', 'access-control-request-method': 'DELETE', 'access-control-request-headers': 'authorization,content-type' },
    });
    expect(ok.headers.get('access-control-allow-methods')).toContain('DELETE');
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://app.example.test');
    const other = await fetch(`${t.baseUrl}/children/${uuid()}/classes/${uuid()}`, {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.test', 'access-control-request-method': 'DELETE' },
    });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });
});
