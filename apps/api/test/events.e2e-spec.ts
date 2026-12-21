import { ModulesService } from '../src/modules/modules.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb } from './helpers';

describe('events', () => {
  let t: TestApp;
  let admin: string;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    await t.db.query('truncate events cascade');
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
  });

  const ev = { title: 'Business Masterclass', startsAt: new Date(Date.now() + 864e5).toISOString(), venue: 'East Legon, Accra', whatsapp: '+233200000000',
    packages: [{ name: 'Masterclass only', priceMinor: 30000, perks: ['Full day'] }, { name: 'Bundle', priceMinor: 50000, wasMinor: 60000, best: true }] };

  it('is off by default and hidden until switched on', async () => {
    expect((await call('GET', '/events/current')).status).toBe(404);
  });

  it('lets an admin publish an event; anyone can read, register and give feedback; only the admin sees the list', async () => {
    await call('PUT', '/studio/modules/events', admin, { enabled: true });
    await t.app.get(ModulesService).reload();
    expect((await call('GET', '/events/current')).body.event).toBeNull();
    const made = await call('POST', '/events', admin, ev);
    expect(made.status).toBe(201);
    expect((await call('GET', '/events/current')).body.event).toBeNull(); // not published yet
    expect((await call('POST', `/events/${made.body.id}/publish`, admin, { published: true })).status).toBe(200);
    const cur = (await call('GET', '/events/current')).body.event;
    expect(cur.packages).toHaveLength(2);
    expect(cur.packages.find((p: any) => p.best).wasMinor).toBe(60000);
    const reg = { packageId: cur.packages[0].id, mode: 'online', name: 'Ama Owusu', phone: '0244000000' };
    expect((await call('POST', `/events/${cur.id}/register`, undefined, reg)).status).toBe(201);
    expect((await call('POST', `/events/${cur.id}/register`, undefined, { ...reg, phone: 'abc' })).status).toBe(400);
    expect((await call('POST', `/events/${cur.id}/register`, undefined, { ...reg, packageId: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    expect((await call('POST', `/events/${cur.id}/feedback`, undefined, { rating: 5, message: 'Great day' })).status).toBe(201);
    expect((await call('POST', `/events/${cur.id}/feedback`, undefined, { rating: 9, message: 'x' })).status).toBe(400);
    expect((await call('GET', '/events')).status).toBe(401);
    const lst = await call('GET', '/events', admin);
    expect(lst.body.events[0]).toMatchObject({ registrations: 1, rating: 5 });
    const regs = (await call('GET', `/events/${cur.id}/registrations`, admin)).body;
    expect(regs.registrations[0]).toMatchObject({ name: 'Ama Owusu', status: 'requested', package: 'Masterclass only' });
    expect((await call('POST', `/events/registrations/${regs.registrations[0].id}/paid`, admin)).status).toBe(200);
  });

  it('refuses non-admins who try to create events', async () => {
    await call('PUT', '/studio/modules/events', admin, { enabled: true });
    await t.app.get(ModulesService).reload();
    const p = await registerParent(t.baseUrl, 'p@example.com');
    expect((await call('POST', '/events', p.accessToken, ev)).status).toBe(403);
  });
});
