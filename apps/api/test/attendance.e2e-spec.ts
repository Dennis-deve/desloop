import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, contactFor } from './helpers';

describe('attendance register', () => {
  let t: TestApp;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await resetDb(t.db); await t.db.query('truncate schools restart identity cascade'); await t.close(); });
  beforeEach(async () => { await resetDb(t.db); await t.db.query('truncate schools restart identity cascade'); });
  const register = async (email: string, role: 'teacher' | 'school_admin') => (await call('POST', '/auth/register', undefined, { email, ...contactFor(email), password: PASSWORD, displayName: role, role })).body.accessToken as string;
  const ago = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

  async function setup() {
    const admin = await register('a@school.test', 'school_admin'); const teacher = await register('t@school.test', 'teacher');
    const school = (await call('POST', '/schools', admin, { name: 'Sunrise Academy' })).body; await t.db.query("update schools set status = 'approved'");
    await call('POST', `/schools/${school.id}/teachers`, admin, { email: 't@school.test' });
    const cls = (await call('POST', '/classes', teacher, { schoolId: school.id, name: 'Basic 3' })).body;
    const made = (await call('POST', `/classes/${cls.id}/students/bulk`, teacher, { schoolHoldsParentConsent: true, students: [{ displayName: 'Kofi Mensah', ageBand: '7-12' }, { displayName: 'Ama Owusu', ageBand: '7-12' }, { displayName: 'Esi Boateng', ageBand: '7-12' }] })).body;
    const ids: Record<string, string> = {};
    for (const s of made.students) ids[s.displayName.split(' ')[0]] = (await t.db.query('select id from users where username = $1', [s.username])).rows[0].id;
    return { admin, teacher, cls, ids, claim: made.students.find((s: any) => s.displayName.startsWith('Kofi')).claimCode as string };
  }

  it('is for the class teacher only', async () => {
    const { admin, cls } = await setup(); const other = await register('t2@school.test', 'teacher');
    expect((await call('GET', `/classes/${cls.id}/attendance`, other)).status).toBe(404);
    expect((await call('GET', `/classes/${cls.id}/attendance`, admin)).status).toBe(403);
    const parent = await registerParent(t.baseUrl, 'p@example.com');
    expect((await call('GET', `/classes/${cls.id}/attendance`, parent.accessToken)).status).toBe(403);
    expect((await call('GET', `/classes/${cls.id}/attendance`)).status).toBe(401);
  });

  it('marks a day, changes it, and keeps the rules about dates and pupils', async () => {
    const { teacher, cls, ids } = await setup();
    const reg = (await call('GET', `/classes/${cls.id}/attendance`, teacher)).body;
    expect(reg.students.map((s: any) => s.name)).toEqual(['Ama Owusu', 'Esi Boateng', 'Kofi Mensah']);
    expect(reg.marked).toBe(0);
    const day = ago(0);
    const put = (body: unknown) => call('PUT', `/classes/${cls.id}/attendance`, teacher, body);
    const r = await put({ day, marks: [{ studentId: ids.Kofi, status: 'present' }, { studentId: ids.Ama, status: 'late', note: 'Bus' }, { studentId: ids.Esi, status: 'absent' }] });
    expect(r.status).toBe(200);
    expect(r.body.marked).toBe(3);
    expect(r.body.students.find((s: any) => s.name === 'Ama Owusu')).toMatchObject({ status: 'late', note: 'Bus' });
    // changing a mark updates it, it does not duplicate
    await put({ day, marks: [{ studentId: ids.Esi, status: 'excused' }] });
    expect((await t.db.query('select count(*)::int n from attendance')).rows[0].n).toBe(3);
    expect((await call('GET', `/classes/${cls.id}/attendance?date=${day}`, teacher)).body.students.find((s: any) => s.name === 'Esi Boateng').status).toBe('excused');
    // rules
    expect((await put({ day: ago(-1), marks: [{ studentId: ids.Kofi, status: 'present' }] })).status).toBe(400);
    expect((await put({ day: ago(61), marks: [{ studentId: ids.Kofi, status: 'present' }] })).status).toBe(400);
    expect((await put({ day, marks: [{ studentId: ids.Kofi, status: 'sleeping' }] })).status).toBe(400);
    const stranger = (await registerParent(t.baseUrl, 'x@example.com')).user.id;
    expect((await put({ day, marks: [{ studentId: stranger, status: 'present' }] })).status).toBe(400);
    expect((await t.db.query(`select count(*)::int n from audit_log where action = 'class.attendance'`)).rows[0].n).toBe(2);
  });

  it('tells a linked parent once when the child is marked absent, and summarises the term', async () => {
    const { teacher, cls, ids, claim } = await setup();
    const parent = await registerParent(t.baseUrl, 'p@example.com');
    expect((await call('POST', '/children/claim', parent.accessToken, { code: claim })).status).toBe(200);
    const put = (day: string, status: string) => call('PUT', `/classes/${cls.id}/attendance`, teacher, { day, marks: [{ studentId: ids.Kofi, status }] });
    await put(ago(0), 'absent'); await put(ago(0), 'absent'); // second save must not notify again
    const notes = (await t.db.query(`select title from notifications where user_id = $1 and kind = 'attendance'`, [parent.user.id])).rows;
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe('Kofi was marked absent');
    await put(ago(1), 'absent'); await put(ago(2), 'absent'); await put(ago(3), 'present'); await put(ago(4), 'late');
    const s = (await call('GET', `/classes/${cls.id}/attendance/summary?days=30`, teacher)).body;
    const kofi = s.pupils.find((p: any) => p.name === 'Kofi Mensah');
    expect(kofi).toMatchObject({ present: 1, late: 1, absent: 3, marked: 5, rate: 40, absentInARow: 3 });
    expect(s.pupils.find((p: any) => p.name === 'Ama Owusu')).toMatchObject({ marked: 0, rate: null, absentInARow: 0 });
    expect(s.daysMarked).toBe(5);
    expect((await call('GET', `/classes/${cls.id}/attendance/summary?days=3`, teacher)).status).toBe(400);
  });
});
