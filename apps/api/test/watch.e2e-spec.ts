import { AssistantsService } from '../src/assistants/assistants.service';
import { ErrorLogService } from '../src/watch/error-log.service';
import { scrub, routeShape } from '../src/watch/scrub';
import { OutboxService } from '../src/connect/outbox.service';
import { WatchService } from '../src/watch/watch.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture } from './helpers';

describe('AI Watch', () => {
  let t: TestApp; let admin: string; let assist: AssistantsService; let watch: WatchService;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  const cfg = () => (assist as any).cfg as { aiServiceUrl: string };
  beforeAll(async () => { t = await createTestApp(); assist = t.app.get(AssistantsService); watch = t.app.get(WatchService);
    const outbox = t.app.get(OutboxService) as any; outbox.cfg = { ...outbox.cfg, connect: { ...outbox.cfg.connect, mail: { provider: 'resend', apiKey: 'k', from: 'x' }, webUrl: 'https://desloop.test' } }; });
  afterAll(async () => { jest.restoreAllMocks(); cfg().aiServiceUrl = ''; await resetDb(t.db); await t.close(); });
  beforeEach(async () => {
    jest.spyOn(process, 'memoryUsage').mockReturnValue({ rss: 100e6, heapTotal: 0, heapUsed: 0, external: 0, arrayBuffers: 0 } as any); // a full test run uses a lot of memory; keep this suite steady
    await resetDb(t.db);
    await t.db.query('truncate app_errors, watch_findings');
    await t.db.query('delete from platform_settings');
    cfg().aiServiceUrl = '';
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await call('POST', '/auth/login', undefined, { identifier: 'admin@example.com', password: PASSWORD })).body.accessToken;
  });
  const seedError = (fp: string, occurrences: number, route = '/children/:id/progress') => t.db.query(
    `insert into app_errors (fingerprint, method, route, status, message, stack, occurrences) values ($1, 'GET', $2, 500, 'Cannot read properties of undefined (reading score)', 'TypeError\n at ProgressService.build (/src/progress.ts:42)', $3)`, [fp, route, occurrences]);

  it('is for platform admins only', async () => {
    const { parent } = await studentFixture(t.baseUrl);
    for (const p of ['/admin/watch', '/admin/watch/summary']) {
      expect((await call('GET', p, parent.accessToken)).status).toBe(403);
      expect((await call('GET', p)).status).toBe(401);
    }
    expect((await call('POST', '/admin/watch/run', parent.accessToken)).status).toBe(403);
    expect((await call('POST', '/admin/watch/ask', parent.accessToken, { question: 'Is all well?' })).status).toBe(403);
  });

  it('scrubs personal data and secrets, and groups ids in routes', () => {
    const s = scrub('user ama@example.com phone +233 24 123 4567 token Bearer abc.def.ghi key gsk_abcdefghijklmnop db postgres://u:p@host/db id 3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90');
    for (const bad of ['ama@example.com', '4567', 'gsk_abcdefghij', 'u:p@host', '3f2a9c1e']) expect(s).not.toContain(bad);
    expect(routeShape('/children/3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90/progress?x=1')).toBe('/children/:id/progress');
    expect(routeShape('/lessons/12/steps/7')).toBe('/lessons/:id/steps/:id');
  });

  it('records a server fault once per kind, scrubbed, with a count', async () => {
    const log = t.app.get(ErrorLogService);
    const boom = () => { const e = new Error('Failed for ama@example.com with Bearer abc.def.ghi'); return e; };
    log.record(boom(), { method: 'GET', originalUrl: '/children/3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90/progress' });
    log.record(boom(), { method: 'GET', originalUrl: '/children/11111111-5b7d-4e8a-9c21-7d4e5f6a8b90/progress' }); // same bug, different child
    await new Promise((r) => setTimeout(r, 300));
    const rows = (await t.db.query('select * from app_errors')).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].route).toBe('/children/:id/progress');
    expect(rows[0].message).not.toContain('ama@example.com');
    expect(rows[0].message).not.toContain('abc.def.ghi');
  });

  it('finds problems, explains them, emails admins once about critical ones, and closes them when they stop', async () => {
    await seedError('aaaaaaaaaaaa', 7);
    const r = (await call('POST', '/admin/watch/run', admin)).body;
    expect(r.status).toBe('critical');
    const keys = r.findings.map((f: any) => f.key);
    expect(keys).toEqual(expect.arrayContaining(['error:aaaaaaaaaaaa', 'ai.off']));
    const err = r.findings.find((f: any) => f.key === 'error:aaaaaaaaaaaa');
    expect(err).toMatchObject({ severity: 'critical', area: 'Server errors' });
    expect(err.playbook.fix.length).toBeGreaterThan(2);
    expect(err.playbook.what).toContain('/children/:id/progress');
    // one email to the admin, not two, even after another run
    const mails = async () => (await t.db.query(`select subject, body from outbox where subject like 'desloop Watch:%'`)).rows;
    expect(await mails()).toHaveLength(1);
    expect((await mails())[0].body).toContain('/admin#watch');
    await call('POST', '/admin/watch/run', admin);
    expect(await mails()).toHaveLength(1);
    expect((await call('GET', '/admin/watch/summary', admin)).body).toMatchObject({ status: 'critical', critical: 1 });
    // the fault stops happening: the item closes by itself
    await t.db.query('delete from app_errors');
    const after = (await call('POST', '/admin/watch/run', admin)).body;
    expect(after.findings.map((f: any) => f.key)).not.toContain('error:aaaaaaaaaaaa');
    expect(after.recentlyFixed.map((f: any) => f.key)).toContain('error:aaaaaaaaaaaa');
    // it comes back the same day: reopened, but the admins are not mailed twice in one day
    await seedError('aaaaaaaaaaaa', 8);
    await call('POST', '/admin/watch/run', admin);
    expect(await mails()).toHaveLength(1);
    expect((await call('GET', '/admin/watch/summary', admin)).body.critical).toBe(1);
  });

  it('does not email when alerts are switched off, and can be snoozed and reopened', async () => {
    expect((await call('PUT', '/admin/watch/settings', admin, { emailAlerts: false })).body).toEqual({ emailAlerts: false });
    await seedError('bbbbbbbbbbbb', 9);
    await call('POST', '/admin/watch/run', admin);
    expect((await t.db.query(`select count(*)::int n from outbox where subject like 'desloop Watch:%'`)).rows[0].n).toBe(0);
    const k = encodeURIComponent('error:bbbbbbbbbbbb');
    expect((await call('POST', `/admin/watch/findings/${k}/snooze`, admin, { hours: 0 })).status).toBe(400);
    const snoozed = (await call('POST', `/admin/watch/findings/${k}/snooze`, admin, { hours: 24 })).body;
    expect(snoozed.findings.find((f: any) => f.key === 'error:bbbbbbbbbbbb').status).toBe('snoozed');
    expect(snoozed.critical).toBe(0); // a snoozed problem does not count
    const back = (await call('POST', `/admin/watch/findings/${k}/reopen`, admin)).body;
    expect(back.findings.find((f: any) => f.key === 'error:bbbbbbbbbbbb').status).toBe('open');
    expect((await call('POST', `/admin/watch/findings/${k}/reopen`, admin)).status).toBe(400);
    expect((await t.db.query(`select action from audit_log where action like 'watch.%' order by id`)).rows.map((x) => x.action)).toEqual(['watch.settings', 'watch.snooze', 'watch.reopen']);
  });

  it('watches message failures, stuck messages, overdue safeguarding and slow deletion reviews', async () => {
    await t.db.query(`insert into outbox (channel, to_addr, body, status, last_error, created_at) select 'sms', '', 'x', 'failed', 'HTTP 401 invalid key', now() from generate_series(1, 11)`);
    await t.db.query(`insert into outbox (channel, to_addr, body, status, created_at) values ('email', 'a@example.com', 'x', 'queued', now() - interval '2 hours')`);
    const u = (await t.db.query(`select id from users limit 1`)).rows[0].id;
    await t.db.query(`insert into safeguarding_cases (source, subject_id, summary, risk, status, created_at) values ('report', $1, 'Needs a look', 'high', 'open', now() - interval '3 hours')`, [u]);
    await t.db.query(`insert into deletion_requests (user_id, status, requested_at) values ($1, 'pending', now() - interval '6 days')`, [u]);
    const r = (await call('POST', '/admin/watch/run', admin)).body;
    const by = Object.fromEntries(r.findings.map((f: any) => [f.key, f]));
    expect(by['outbox.failed']).toMatchObject({ severity: 'critical' });
    expect(by['outbox.failed'].evidence.topError).toContain('401');
    expect(by['safeguarding.overdue']).toMatchObject({ severity: 'critical', evidence: { count: 1 } });
    expect(by['deletions.overdue']).toMatchObject({ severity: 'warning' });
    expect(JSON.stringify(by['safeguarding.overdue'])).not.toContain('Needs a look'); // no case details leave the queue
  });

  it('asks the AI for a diagnosis using only scrubbed facts, and falls back to the written fix when the AI is away', async () => {
    await seedError('cccccccccccc', 6);
    await t.db.query(`insert into app_errors (fingerprint, method, route, message, stack, occurrences) values ('dddddddddddd', 'POST', '/x', 'Failed for kojo@example.com', 'Error', 1)`);
    await call('POST', '/admin/watch/run', admin); // AI not configured here: the run still works
    const k = encodeURIComponent('error:cccccccccccc');
    expect((await call('POST', `/admin/watch/findings/${k}/explain`, admin)).status).toBe(503);
    cfg().aiServiceUrl = 'http://ai.test';
    const sent: any[] = [];
    assist.fetcher = (async (u: any, init: any) => { sent.push({ u: String(u), body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ text: 'What happened: the page crashed.\nMost likely cause: a missing score.\nHow to fix it:\n1. Check the logs.\nHow urgent: today', source: 'model' }) }; }) as any;
    const ex = await call('POST', `/admin/watch/findings/${k}/explain`, admin);
    expect(ex.status).toBe(200);
    expect(ex.body.text).toContain('What happened');
    expect(sent[0].u).toBe('http://ai.test/assist/watch_diagnose');
    expect(sent[0].body.material).toContain('/children/:id/progress');
    const kojo = (await call('POST', `/admin/watch/findings/${encodeURIComponent('error:dddddddddddd')}/explain`, admin));
    expect(kojo.status).toBe(200);
    expect(JSON.stringify(sent)).not.toContain('kojo@example.com');
    expect((await call('GET', '/admin/watch', admin)).body.findings.find((f: any) => f.key === 'error:cccccccccccc').explanation.text).toContain('What happened');
    // the AI answers 503: a plain message, and the written steps remain
    assist.fetcher = (async () => ({ ok: false, status: 503, json: async () => ({}) })) as any;
    const down = await call('POST', `/admin/watch/findings/${k}/explain`, admin);
    expect(down.status).toBe(503);
    expect(down.body.message).toContain('written fix steps');
    expect((await call('POST', `/admin/watch/findings/${encodeURIComponent('error:nope')}/explain`, admin)).status).toBe(404);
  });

  it('answers questions from the current findings and numbers', async () => {
    await seedError('eeeeeeeeeeee', 6);
    await call('POST', '/admin/watch/run', admin);
    cfg().aiServiceUrl = 'http://ai.test';
    let material = '';
    assist.fetcher = (async (u: any, init: any) => { material = JSON.parse(init.body).material; return { ok: true, status: 200, json: async () => ({ text: 'One route is failing.', source: 'model' }) }; }) as any;
    const r = await call('POST', '/admin/watch/ask', admin, { question: 'Why are parents seeing errors?' });
    expect(r.body.text).toBe('One route is failing.');
    expect(material).toContain('Why are parents seeing errors?');
    expect(material).toContain('/children/:id/progress');
    expect((await call('POST', '/admin/watch/ask', admin, { question: 'hi' })).status).toBe(400);
  });
});
