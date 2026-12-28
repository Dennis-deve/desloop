import { csvCell } from '../src/waitlist/waitlist.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb } from './helpers';

describe('waitlist and applications', () => {
  let t: TestApp; let admin: string;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
  });
  const person = (o: object = {}) => ({ kind: 'parent', name: 'Ama Mensah', email: 'Ama@Example.com', country: 'Ghana', consent: true, details: { children: 2, ageBands: '7-12' }, ...o });

  it('anyone can join; the same email twice does not make a second row and does not reveal anything', async () => {
    expect((await call('POST', '/waitlist', undefined, person())).status).toBe(200);
    expect((await call('POST', '/waitlist', undefined, person({ name: 'Ama M.' }))).status).toBe(200);
    const rows = (await t.db.query('select name, email from waitlist')).rows;
    expect(rows).toEqual([{ name: 'Ama M.', email: 'ama@example.com' }]);
    expect((await call('GET', '/waitlist/count')).body.count).toBe(1);
  });

  it('needs consent, a real email and known fields; robots are told yes but nothing is kept', async () => {
    expect((await call('POST', '/waitlist', undefined, person({ consent: false }))).status).toBe(400);
    expect((await call('POST', '/waitlist', undefined, person({ email: 'nope' }))).status).toBe(400);
    expect((await call('POST', '/waitlist', undefined, person({ kind: 'boss' }))).status).toBe(400);
    expect((await call('POST', '/waitlist', undefined, person({ details: { sql: 'x' } }))).status).toBe(400);
    expect((await call('POST', '/waitlist', undefined, person({ email: 'bot@example.com', website: 'http://spam' }))).status).toBe(200);
    expect((await t.db.query('select count(*)::int n from waitlist')).rows[0].n).toBe(0);
  });

  it('team and investor sign-ups are kept apart from the public count', async () => {
    await call('POST', '/waitlist', undefined, person({ kind: 'team', email: 't@example.com', details: { role: 'Business development', hoursPerWeek: 10, skills: 'sales' } }));
    await call('POST', '/waitlist', undefined, person({ kind: 'investor', email: 'i@example.com', details: { cheque: '10k-50k USD' } }));
    await call('POST', '/waitlist', undefined, person({ kind: 'learner', email: 'l@example.com' }));
    expect((await call('GET', '/waitlist/count')).body.count).toBe(1);
  });

  it('only the platform admin can see, change and export people', async () => {
    await call('POST', '/waitlist', undefined, person({ message: '=HYPERLINK("http://x")' }));
    const plain = (await registerParent(t.baseUrl, 'plain@example.com')).accessToken;
    expect((await call('GET', '/admin/waitlist')).status).toBe(401);
    expect((await call('GET', '/admin/waitlist', plain)).status).toBe(403);
    expect((await call('GET', '/admin/waitlist.csv', plain)).status).toBe(403);
    const list = await call('GET', '/admin/waitlist?kind=parent', admin);
    expect(list.body.total).toBe(1); expect(list.body.byStatus.new).toBe(1);
    const id = list.body.people[0].id;
    expect((await call('PUT', `/admin/waitlist/${id}`, admin, { status: 'interview', notes: 'Call Friday' })).status).toBe(200);
    expect((await call('PUT', `/admin/waitlist/${id}`, admin, { status: 'maybe' })).status).toBe(400);
    expect((await call('PUT', `/admin/waitlist/${id}`, admin, {})).status).toBe(400);
    expect((await call('GET', '/admin/waitlist?status=interview&search=ama', admin)).body.people).toHaveLength(1);
    expect((await call('GET', '/admin/waitlist?search=zzz', admin)).body.people).toHaveLength(0);
    const csv = await call('GET', '/admin/waitlist.csv', admin);
    expect(csv.status).toBe(200); expect(String(csv.body)).toContain(`"'=HYPERLINK`);
    expect((await t.db.query(`select count(*)::int n from audit_log where action = 'waitlist.update'`)).rows[0].n).toBe(1);
  });

  it('csv cells cannot run as formulas', () => {
    expect(csvCell('=1+1')).toBe(`"'=1+1"`); expect(csvCell('+233')).toBe(`"'+233"`); expect(csvCell('a "b"')).toBe('"a ""b"""'); expect(csvCell(null)).toBe('""');
  });
});
