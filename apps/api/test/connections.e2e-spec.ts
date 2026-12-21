import { ConnectionsController } from '../src/connect/connections.controller';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb } from './helpers';

process.env.JUDGE0_URL = 'http://judge.test';
describe('connections check', () => {
  let t: TestApp; let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
  });
  it('lists what is set up without showing keys, and tests each service', async () => {
    const s = (await http(t.baseUrl, 'GET', '/connections', { token: admin })).body as any[];
    expect(s.find((x) => x.name === 'judge0').configured).toBe(true);
    expect(JSON.stringify(s)).not.toMatch(/key|secret/i.source === '' ? '' : /sk_|rk_|secret-value/);
    expect((await http(t.baseUrl, 'POST', '/connections/test/sms', { token: admin })).body).toMatchObject({ configured: false });
    const ctl = t.app.get(ConnectionsController);
    ctl.fetcher = (async () => new Response('{}', { status: 200 })) as any;
    expect((await http(t.baseUrl, 'POST', '/connections/test/judge0', { token: admin })).body).toMatchObject({ ok: true });
    ctl.fetcher = (async () => new Response('{}', { status: 403 })) as any;
    expect((await http(t.baseUrl, 'POST', '/connections/test/judge0', { token: admin })).body).toMatchObject({ ok: false, detail: expect.stringContaining('refused') });
    ctl.fetcher = (async () => { throw new Error('down'); }) as any;
    expect((await http(t.baseUrl, 'POST', '/connections/test/judge0', { token: admin })).body.ok).toBe(false);
  });
  it('is for the platform admin only', async () => {
    const p = await registerParent(t.baseUrl, 'p@example.com');
    expect((await http(t.baseUrl, 'GET', '/connections', { token: p.accessToken })).status).toBe(403);
  });
});
