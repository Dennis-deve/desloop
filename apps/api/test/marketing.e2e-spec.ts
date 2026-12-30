import { OutboxService } from '../src/connect/outbox.service';
import { PASSWORD, TestApp, createChild, createTestApp, http, registerParent, resetDb } from './helpers';

describe('email marketing', () => {
  let t: TestApp; let admin: string; let outbox: OutboxService; let sent: { to: string; subject: string; body: string }[];
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
    outbox = t.app.get(OutboxService); sent = [];
    const cfg = (outbox as any).cfg;
    (outbox as any).cfg = { ...cfg, connect: { ...cfg.connect, mail: { provider: 'resend', apiKey: 'k', from: 'x' }, webUrl: 'https://desloop.test' } };
    outbox.fetcher = (async (_u: string, init: any) => { const b = JSON.parse(init.body); sent.push({ to: b.to[0], subject: b.subject, body: b.text }); return new Response('{}', { status: 200 }); }) as any;
    await t.db.query(`delete from outbox`);
  });
  const wl = (email: string, kind = 'parent', name = 'Ama Mensah') => t.db.query(`insert into waitlist (kind, name, email) values ($1,$2,$3)`, [kind, name, email]);
  const draft = (o: object = {}) => call('POST', '/admin/campaigns', admin, { subject: 'We are open', body: 'Hello {{name}}, the doors are open.', audience: 'waitlist', ...o });

  it('is for platform admins only', async () => {
    const p = await registerParent(t.baseUrl, 'p@example.com');
    expect((await call('GET', '/admin/campaigns', p.accessToken)).status).toBe(403);
    expect((await call('GET', '/admin/campaigns')).status).toBe(401);
  });

  it('sends the waitlist an email with their name and a working unsubscribe link, once', async () => {
    await wl('ama@example.com'); await wl('kofi@example.com', 'learner', 'Kofi Boateng'); await wl('team@example.com', 'team', 'Team Person'); await wl('no@example.com', 'parent', 'No Thanks');
    await t.db.query(`update waitlist set status = 'declined' where email = 'no@example.com'`);
    const c = (await draft()).body;
    const pv = (await call('POST', `/admin/campaigns/${c.id}/preview`, admin)).body;
    expect(pv.recipients).toBe(2); // not team applicants, not people who declined
    expect(pv.text).toContain('Hello Ama,');
    expect((await call('POST', `/admin/campaigns/${c.id}/send`, admin)).body.queued).toBe(2);
    expect((await call('POST', `/admin/campaigns/${c.id}/send`, admin)).status).toBe(409); // never twice
    await outbox.drain();
    expect(sent.map((s) => s.to).sort()).toEqual(['ama@example.com', 'kofi@example.com']);
    const mail = sent.find((s) => s.to === 'kofi@example.com')!;
    expect(mail.body).toContain('Hello Kofi,'); expect(mail.body).toContain('joined the desloop Academy list');
    const token = mail.body.match(/unsubscribe\?t=([\w.-]+)/)![1];
    expect((await call('POST', '/unsubscribe', undefined, { token: token.slice(0, -2) + 'xx' })).status).toBe(400); // forged
    expect((await call('POST', '/unsubscribe', undefined, { token })).status).toBe(200);
    expect((await call('POST', '/unsubscribe', undefined, { token })).status).toBe(200); // safe to repeat
    const next = (await draft({ subject: 'Second' })).body;
    expect((await call('POST', `/admin/campaigns/${next.id}/preview`, admin)).body.recipients).toBe(1);
    const done = (await call('GET', `/admin/campaigns/${c.id}`, admin)).body;
    expect(done).toMatchObject({ status: 'sent', recipients: 2, delivery: { sent: 2 } });
    expect((await t.db.query(`select count(*)::int n from audit_log where action = 'campaign.send'`)).rows[0].n).toBe(1);
  });

  it('only emails accounts that said yes, never children, and the link turns it off', async () => {
    const p1 = await registerParent(t.baseUrl, 'yes@example.com'); const p2 = await registerParent(t.baseUrl, 'no@example.com');
    await createChild(t.baseUrl, p1.accessToken, 'kid_one', 'sunshine1');
    expect((await call('PUT', '/account/contact', p1.accessToken, { marketingEmail: true })).body.marketingEmail).toBe(true);
    const c = (await draft({ audience: 'parents', body: 'Hi {{name}}, news for you.' })).body;
    expect((await call('POST', `/admin/campaigns/${c.id}/preview`, admin)).body.recipients).toBe(1);
    await call('POST', `/admin/campaigns/${c.id}/send`, admin); await outbox.drain();
    expect(sent.map((s) => s.to)).toEqual(['yes@example.com']);
    const token = sent[0].body.match(/unsubscribe\?t=([\w.-]+)/)![1];
    await call('POST', '/unsubscribe', undefined, { token });
    expect((await call('GET', '/account/contact', p1.accessToken)).body.marketingEmail).toBe(false);
    expect(p2.accessToken).toBeTruthy();
  });

  it('checks the draft, can send a test to the admin, and says so when email is not set up', async () => {
    expect((await draft({ subject: 'x' })).status).toBe(400);
    expect((await draft({ audience: 'everyone' })).status).toBe(400);
    const c = (await draft()).body;
    expect((await call('PUT', `/admin/campaigns/${c.id}`, admin, { subject: 'New subject', body: 'Hello again {{name}}, a new body.', audience: 'waitlist' })).status).toBe(200);
    const test = await call('POST', `/admin/campaigns/${c.id}/test`, admin);
    expect(test.body.sentTo).toBe('admin@example.com');
    expect(sent[0].subject).toBe('[TEST] New subject');
    (outbox as any).cfg = { ...(outbox as any).cfg, connect: { ...(outbox as any).cfg.connect, mail: { provider: null, apiKey: '', from: '' } } };
    expect((await call('POST', `/admin/campaigns/${c.id}/send`, admin)).status).toBe(503);
    expect((await call('POST', `/admin/campaigns/${c.id}/send`, admin)).status).not.toBe(200);
    expect((await t.db.query('select status from campaigns where id = $1', [c.id])).rows[0].status).toBe('draft'); // nothing was marked sent
  });
});
