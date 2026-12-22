import { RetentionService } from '../src/retention/retention.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture } from './helpers';

describe('data clean-up', () => {
  let t: TestApp; let admin: string;
  const call = (m: 'GET' | 'POST', p: string, token?: string) => http(t.baseUrl, m, p, { token });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
  });

  it('previews, removes only old operational rows, and keeps everything that matters', async () => {
    const { student } = await studentFixture(t.baseUrl);
    const id = student.user.id;
    await t.db.query(`insert into notifications (user_id, kind, title, body, created_at) values ($1,'x','old','b', now() - interval '200 days'), ($1,'x','new','b', now() - interval '2 days')`, [id]);
    await t.db.query(`insert into outbox (user_id, channel, to_addr, body, status, created_at) values ($1,'email','a@example.com','b','sent', now() - interval '100 days'), ($1,'email','b@example.com','b','queued', now() - interval '100 days'), ($1,'email','c@example.com','b','sent', now() - interval '1 day')`, [id]);
    await t.db.query(`insert into lesson_progress (id, student_id, lesson_id, completed, furthest_step, client_updated_at, updated_at) values (gen_random_uuid(), $1, 'html-intro', true, 3, now() - interval '900 days', now() - interval '900 days')`, [id]);
    const pre = await call('GET', '/admin/retention', admin);
    expect(pre.status).toBe(200);
    expect(pre.body.rules.find((r: any) => r.key === 'notifications').rows).toBe(1);
    expect(pre.body.rules.find((r: any) => r.key === 'outbox').rows).toBe(1);
    expect(pre.body.rules.find((r: any) => r.key === 'audit_log')).toMatchObject({ olderThanDays: 1825 }); // policy default: 5 years
    expect((await t.db.query('select count(*)::int n from notifications where title = $1', ['old'])).rows[0].n).toBe(1); // preview removed nothing
    const run = await call('POST', '/admin/retention/run', admin);
    expect(run.body.removed).toMatchObject({ notifications: 1, outbox: 1 });
    expect((await t.db.query(`select title from notifications order by title`)).rows.map((r: any) => r.title)).not.toContain('old');
    expect((await t.db.query(`select status from outbox order by status`)).rows.map((r: any) => r.status)).toEqual(['queued', 'sent']); // queued mail is never dropped
    expect((await t.db.query('select count(*)::int n from lesson_progress')).rows[0].n).toBe(1); // learning is kept
    expect((await t.db.query(`select count(*)::int n from audit_log where action = 'retention.run'`)).rows[0].n).toBe(1);
  });

  it('audit-log clean-up keeps 5 years and never less', async () => {
    const svc = t.app.get(RetentionService); const cfg = (svc as any).cfg;
    await t.db.query(`insert into audit_log (action, entity, at) values ('t','x', now() - interval '2000 days'), ('t','x', now() - interval '400 days')`);
    cfg.retentionAuditDays = 30; // too short: raised to 1825
    const pre = await svc.preview();
    expect(pre.rules.find((r) => r.key === 'audit_log')).toMatchObject({ olderThanDays: 1825, rows: 1 });
    cfg.retentionAuditDays = 0;
  });

  it('is admin only', async () => {
    const p = await registerParent(t.baseUrl, 'plain@example.com');
    expect((await call('GET', '/admin/retention', p.accessToken)).status).toBe(403);
    expect((await call('POST', '/admin/retention/run', p.accessToken)).status).toBe(403);
  });
});

import { InsightsService } from '../src/insights/insights.service';
describe('chief of staff brief', () => {
  let t: TestApp; let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
  });
  it('sends only counts to the AI and returns the brief with warnings', async () => {
    const svc = t.app.get(InsightsService); (svc as any).cfg.aiServiceUrl = 'http://ai.test';
    let sent: any;
    svc.fetcher = (async (_u: any, init: any) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ text: 'What the numbers say ...', source: 'x', warnings: ['check 87'] }), { status: 200 }); }) as any;
    const r = await http(t.baseUrl, 'POST', '/insights/brief', { token: admin });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ text: expect.stringContaining('numbers'), warnings: ['check 87'] });
    expect(JSON.stringify(sent)).not.toMatch(/admin@example\.com|@/); // no emails or names go to the model
    expect(sent.metrics.users.platform_admin).toBe(1);
    (svc as any).cfg.aiServiceUrl = '';
    expect((await http(t.baseUrl, 'POST', '/insights/brief', { token: admin })).status).toBe(503);
    const p = await registerParent(t.baseUrl, 'plain@example.com');
    expect((await http(t.baseUrl, 'POST', '/insights/brief', { token: p.accessToken })).status).toBe(403);
  });
});
