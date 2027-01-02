import { PASSWORD, TestApp, createTestApp, http, loginStudent, registerParent, resetDb , contactFor } from './helpers';

describe('school-created pupil accounts', () => {
  let t: TestApp;
  const call = (m: 'GET' | 'POST', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.db); await t.db.query('truncate schools restart identity cascade'); });
  const register = async (email: string, role: 'teacher' | 'school_admin') => (await call('POST', '/auth/register', undefined, { email, ...contactFor(email), password: PASSWORD, displayName: role, role })).body.accessToken as string;

  it('needs the consent confirmation, then makes working logins; the parent can claim one', async () => {
    const admin = await register('a@school.test', 'school_admin'); const teacher = await register('t@school.test', 'teacher');
    const school = (await call('POST', '/schools', admin, { name: 'Sunrise Academy' })).body; await t.db.query("update schools set status = 'approved'");
    await call('POST', `/schools/${school.id}/teachers`, admin, { email: 't@school.test' });
    const cls = (await call('POST', '/classes', teacher, { schoolId: school.id, name: 'Basic 3' })).body;
    const students = [{ displayName: 'Kofi Mensah', ageBand: '7-12' }, { displayName: 'Ama Owusu', ageBand: '7-12' }];

    expect((await call('POST', `/classes/${cls.id}/students/bulk`, teacher, { students })).status).toBe(400);
    expect((await call('POST', `/classes/${cls.id}/students/bulk`, teacher, { students, schoolHoldsParentConsent: false })).status).toBe(400);
    const other = await register('t2@school.test', 'teacher');
    expect((await call('POST', `/classes/${cls.id}/students/bulk`, other, { students, schoolHoldsParentConsent: true })).status).toBe(404);

    const res = await call('POST', `/classes/${cls.id}/students/bulk`, teacher, { students, schoolHoldsParentConsent: true });
    expect(res.status).toBe(201);
    const [kofi] = res.body.students;
    expect(kofi.username).toMatch(/^kofi\d{4}$/);
    expect((await loginStudent(t.baseUrl, kofi.username, kofi.password)).accessToken).toBeTruthy();
    const prog = await call('GET', `/classes/${cls.id}/progress`, teacher);
    expect(JSON.stringify(prog.body)).toContain('Kofi');
    const stored = await t.db.query('select password_hash from users where username = $1', [kofi.username]);
    expect(stored.rows[0].password_hash).not.toContain(kofi.password);

    const reset = await call('POST', `/classes/${cls.id}/students/${(await t.db.query('select id from users where username=$1', [kofi.username])).rows[0].id}/reset-password`, admin);
    expect(reset.body.password).toHaveLength(8);
    expect((await loginStudent(t.baseUrl, kofi.username, reset.body.password)).accessToken).toBeTruthy();

    const parent = await registerParent(t.baseUrl, 'p@example.com');
    expect((await call('POST', '/children/claim', parent.accessToken, { code: 'WRONG123' })).status).toBe(404);
    expect((await call('POST', '/children/claim', parent.accessToken, { code: kofi.claimCode })).status).toBe(200);
    expect((await call('POST', '/children/claim', parent.accessToken, { code: kofi.claimCode })).status).toBe(404);
    const basis = await t.db.query(`select consent_basis from class_students cs join users u on u.id = cs.student_id where u.username = $1`, [kofi.username]);
    expect(basis.rows[0].consent_basis).toBe('parent');
    const logs = await t.db.query(`select action from audit_log where action in ('school.students_created','child.claimed')`);
    expect(logs.rows.length).toBe(2);
  });

  it('takes a whole class from a spreadsheet: up to 200 at once, all or nothing', async () => {
    const admin = await register('a@school.test', 'school_admin'); const teacher = await register('t@school.test', 'teacher');
    const school = (await call('POST', '/schools', admin, { name: 'Sunrise Academy' })).body; await t.db.query("update schools set status = 'approved'");
    await call('POST', `/schools/${school.id}/teachers`, admin, { email: 't@school.test' });
    const cls = (await call('POST', '/classes', teacher, { schoolId: school.id, name: 'Basic 5' })).body;
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ displayName: `Pupil Number${i}`, ageBand: i % 2 ? '13-17' : '7-12' }));
    expect((await call('POST', `/classes/${cls.id}/students/bulk`, teacher, { students: rows(201), schoolHoldsParentConsent: true })).status).toBe(400);
    const ok = await call('POST', `/classes/${cls.id}/students/bulk`, teacher, { students: rows(150), schoolHoldsParentConsent: true });
    expect(ok.status).toBe(201);
    expect(ok.body.students).toHaveLength(150);
    expect(new Set(ok.body.students.map((s: any) => s.username)).size).toBe(150);
    expect((await t.db.query('select count(*)::int n from class_students where class_id = $1', [cls.id])).rows[0].n).toBe(150);
    await t.db.query('update schools set seat_limit = 160');
    const over = await call('POST', `/classes/${cls.id}/students/bulk`, teacher, { students: rows(20), schoolHoldsParentConsent: true });
    expect(over.status).toBe(409);
    expect((await t.db.query('select count(*)::int n from class_students where class_id = $1', [cls.id])).rows[0].n).toBe(150); // nothing half-made
  });
});
