import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb } from './helpers';

describe('invoices and data exports', () => {
  let t: TestApp; let admin: string; let adminId: string;
  const call = (m: 'GET' | 'POST', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db); await t.db.query('alter sequence school_invoice_seq restart');
    const a = await registerParent(t.baseUrl, 'admin@example.com'); adminId = a.user.id;
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [adminId]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
  });

  async function school() {
    const owner = await registerParent(t.baseUrl, 'school@example.com');
    await t.db.query(`update users set role = 'school_admin' where id = $1`, [owner.user.id]);
    const login = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'school@example.com', password: PASSWORD } })).body.accessToken;
    const s = await t.db.query(`insert into schools (name, created_by) values ('Bright School', $1) returning id`, [owner.user.id]);
    const c = await t.db.query(`insert into classes (school_id, teacher_id, name, join_code) values ($1,$2,'Class 1','ABCDEFGH') returning id`, [s.rows[0].id, owner.user.id]);
    for (const n of ['a', 'b', 'c']) {
      const u = await t.db.query(`insert into users (role, username, password_hash, display_name, age_band, created_by) values ('student', $1, 'x', $1, '7-12', $2) returning id`, [`kid${n}`, owner.user.id]);
      await t.db.query(`insert into class_students (class_id, student_id, consented_by) values ($1,$2,$3)`, [c.rows[0].id, u.rows[0].id, owner.user.id]);
    }
    await t.db.query(`update users set status = 'disabled' where username = 'kidc'`);
    return { id: s.rows[0].id as string, login };
  }

  it('issues an invoice from active learners, numbers it, marks it paid once', async () => {
    const s = await school();
    const bad = await call('POST', '/admin/invoices', admin, { schoolId: s.id, unitPriceMinor: 500, periodStart: '2027-02-01', periodEnd: '2027-01-01' });
    expect(bad.status).toBe(400);
    const r = await call('POST', '/admin/invoices', admin, { schoolId: s.id, unitPriceMinor: 500, periodStart: '2027-01-01', periodEnd: '2027-03-31', note: 'Term 1' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ number: 'INV-2027-0001', learners: 2, amountMinor: 1000, status: 'issued', school: 'Bright School' });
    const mine = await call('GET', '/school/invoices', s.login);
    expect(mine.body.invoices).toHaveLength(1);
    expect((await call('GET', `/school/invoices/${r.body.id}`, s.login)).status).toBe(200);
    const other = await registerParent(t.baseUrl, 'plain@example.com');
    expect((await call('GET', '/admin/invoices', other.accessToken)).status).toBe(403);
    const paid = await call('POST', `/admin/invoices/${r.body.id}/paid`, admin, { note: 'MoMo ref 123' });
    expect(paid.body.status).toBe('paid');
    expect((await call('POST', `/admin/invoices/${r.body.id}/void`, admin, {})).status).toBe(409);
    const n2 = await call('POST', '/admin/invoices', admin, { schoolId: s.id, unitPriceMinor: 0, periodStart: '2027-04-01', periodEnd: '2027-06-30' });
    expect(n2.body.number).toBe('INV-2027-0002');
  });

  it('exports aggregated datasets only, as json or csv', async () => {
    await t.db.query(`insert into lesson_progress (id, student_id, lesson_id, completed, client_updated_at) select gen_random_uuid(), id, 'html-intro', true, now() from users where id = $1`, [adminId]);
    const list = await call('GET', '/admin/exports', admin);
    expect(list.body.datasets.map((d: any) => d.key)).toContain('signups_by_week');
    const j = await call('GET', '/admin/exports/lesson_completions', admin);
    expect(j.body.rows).toEqual([{ lesson_id: 'html-intro', completions: 1, learners: 1 }]);
    const c = await call('GET', '/admin/exports/signups_by_week?format=csv', admin);
    expect(c.body.csv.split('\n')[0]).toBe('week,role,age_band,accounts');
    expect(c.body.csv).not.toMatch(/@|example\.com/);
    expect((await call('GET', '/admin/exports/users', admin)).status).toBe(404);
    const other = await registerParent(t.baseUrl, 'plain@example.com');
    expect((await call('GET', '/admin/exports/signups_by_week', other.accessToken)).status).toBe(403);
    expect((await t.db.query(`select 1 from audit_log where action = 'export.dataset'`)).rowCount).toBeGreaterThan(0);
  });
});
