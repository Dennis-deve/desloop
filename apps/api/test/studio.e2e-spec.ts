import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { ContentService } from '../src/content/content.service';
import { LESSONS } from '../src/content/lessons';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture } from './helpers';

const { id: _id, order: _order, ...base } = LESSONS[0] as any;
const aiLesson = { ...base, title: 'HTML: links' };

describe('content studio', () => {
  let t: TestApp;
  let ai: Server;
  let mode: 'ok' | '503' | '502' | 'broken' = 'ok';
  let calls: any[] = [];

  beforeAll(async () => {
    ai = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        calls.push({ headers: req.headers, body: JSON.parse(raw || '{}') });
        res.setHeader('content-type', 'application/json');
        if (mode === '503') { res.statusCode = 503; res.end('{}'); return; }
        if (mode === '502') { res.statusCode = 502; res.end('{}'); return; }
        const lesson = mode === 'broken' ? { ...aiLesson, realLife: undefined } : aiLesson;
        res.end(JSON.stringify({ lesson, source: 'primary' }));
      });
    });
    await new Promise<void>((r) => ai.listen(0, '127.0.0.1', r));
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${(ai.address() as AddressInfo).port}`;
    process.env.AI_SERVICE_KEY = 'svc-key';
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
    await new Promise((r) => ai.close(r));
    delete process.env.AI_SERVICE_URL;
    delete process.env.AI_SERVICE_KEY;
  });

  let admin: string;
  let student: string;
  beforeEach(async () => {
    mode = 'ok';
    calls = [];
    await resetDb(t.db);
    await t.app.get(ContentService).reload(); // the test wiped the tables under the cache
    const f = await studentFixture(t.baseUrl);
    student = f.student.accessToken;
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
  });

  const generate = (body: object = { track: 'html', topic: 'links' }, tk = admin) => http(t.baseUrl, 'POST', '/studio/generate', { token: tk, body });
  const manual = (content: any = { ...base, id: 'my-lesson', order: 500 }) => http(t.baseUrl, 'POST', '/studio/drafts', { token: admin, body: { content } });
  const catalogIds = async (tk = student) => (await http(t.baseUrl, 'GET', '/content/catalog', { token: tk })).body.lessons.map((l: any) => l.id);

  it('is for platform admins only', async () => {
    expect((await generate(undefined, student)).status).toBe(403);
    expect((await http(t.baseUrl, 'GET', '/studio/drafts', { token: student })).status).toBe(403);
    expect((await http(t.baseUrl, 'GET', '/studio/drafts')).status).toBe(401);
  });

  it('drafts a lesson with the AI service, assigns an id and order, and does not publish it', async () => {
    const r = await generate({ track: 'css', topic: 'colours', ageBand: '7-12' });
    expect(r.status).toBe(201);
    expect(calls[0].headers['x-service-key']).toBe('svc-key');
    expect(calls[0].body).toMatchObject({ track: 'css', topic: 'colours', age_band: '7-12' });
    expect(r.body).toMatchObject({ status: 'draft', origin: 'ai', track: 'css' });
    expect(r.body.content.id).toMatch(/^html-links-[0-9a-f]{4}$/);
    expect(r.body.content.order).toBeGreaterThan(100);
    expect(await catalogIds()).toEqual(['html-intro', 'css-colors', 'js-first']);
  });

  it('says so when no AI model is available instead of inventing a lesson', async () => {
    mode = '503';
    expect((await generate()).status).toBe(503);
    mode = '502';
    expect((await generate()).status).toBe(502);
    mode = 'broken';
    expect((await generate()).status).toBe(502);
    expect(await t.db.query('select 1 from lesson_drafts')).toHaveProperty('rowCount', 0);
  });

  it('rejects a manual lesson without real-life text or a why on a step', async () => {
    expect((await manual({ ...base, id: 'x', order: 1, realLife: undefined })).status).toBe(400);
    const steps = base.steps.map((s: any, i: number) => (i === 0 ? { ...s, why: 'short' } : s));
    expect((await manual({ ...base, id: 'x', order: 1, steps })).status).toBe(400);
    expect((await manual({ ...base, id: 'html-intro', order: 1 })).status).toBe(409);
  });

  it('walks draft, review, approval and then serves the lesson to learners', async () => {
    const d = (await manual()).body;
    const url = `/studio/drafts/${d.id}`;
    expect((await http(t.baseUrl, 'POST', `${url}/approve`, { token: admin })).status).toBe(409); // not reviewed yet
    expect((await http(t.baseUrl, 'POST', `${url}/submit`, { token: admin })).body.status).toBe('in_review');
    expect(await catalogIds()).not.toContain('my-lesson');

    const ok = await http(t.baseUrl, 'POST', `${url}/approve`, { token: admin });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('approved');
    expect(await catalogIds()).toContain('my-lesson');
    const lesson = await http(t.baseUrl, 'GET', '/content/lessons/my-lesson', { token: student });
    expect(lesson.status).toBe(200);
    expect(lesson.body.realLife.youCouldBuild).toBeTruthy();
    expect((await http(t.baseUrl, 'PUT', url, { token: admin, body: { content: { ...base, id: 'my-lesson', order: 500 } } })).status).toBe(409); // locked
    const log = await t.db.query(`select action from audit_log where action like 'studio.%' order by id`);
    expect(log.rows.map((r) => r.action)).toEqual(['studio.create', 'studio.submit', 'studio.approve']);
  });

  it('lets a reviewer reject with a note, then the author edits and resubmits', async () => {
    const d = (await manual()).body;
    const url = `/studio/drafts/${d.id}`;
    await http(t.baseUrl, 'POST', `${url}/submit`, { token: admin });
    expect((await http(t.baseUrl, 'POST', `${url}/reject`, { token: admin, body: {} })).status).toBe(400); // note required
    const rej = await http(t.baseUrl, 'POST', `${url}/reject`, { token: admin, body: { note: 'Make the quiz easier' } });
    expect(rej.body).toMatchObject({ status: 'rejected', reviewNote: 'Make the quiz easier' });
    const edit = await http(t.baseUrl, 'PUT', url, { token: admin, body: { content: { ...base, id: 'my-lesson', order: 500, title: 'Better' } } });
    expect(edit.body).toMatchObject({ status: 'draft', title: 'Better' });
    expect((await http(t.baseUrl, 'POST', `${url}/submit`, { token: admin })).body.status).toBe('in_review');
    expect(await catalogIds()).not.toContain('my-lesson');
  });

  it('never serves a published lesson that no longer passes the content rules', async () => {
    const d = (await manual()).body;
    await http(t.baseUrl, 'POST', `/studio/drafts/${d.id}/submit`, { token: admin });
    await http(t.baseUrl, 'POST', `/studio/drafts/${d.id}/approve`, { token: admin });
    await t.db.query(`update published_lessons set content = content - 'realLife'`);
    await t.app.get(ContentService).reload();
    expect(await catalogIds()).toEqual(['html-intro', 'css-colors', 'js-first']);
  });
});
