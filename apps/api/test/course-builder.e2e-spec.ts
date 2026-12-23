import { CourseBuilderService } from '../src/studio/course-builder.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb } from './helpers';

const lesson = (title: string) => ({
  title, track: 'html', minutes: 20,
  realLife: { whatItIs: 'A link is a word you tap to go elsewhere.', whatItDoes: 'It opens another page for you.', whereUsed: ['Shops', 'Schools'], youCouldBuild: 'A page of links to games.' },
  steps: [
    { type: 'read', title: 'Links', body: 'A link takes you to another page.', why: 'Every website is joined to others by links.' },
    { type: 'practical', title: 'Share a page', brief: 'Make a small page and bring back its link to show us.', options: [
      { tool: 'scratch', steps: ['Open Scratch and press Create.', 'Make a sprite move.'], deliverable: 'The Scratch link' },
      { tool: 'inapp', steps: ['Write a heading.', 'Save it.'], deliverable: 'A saved page', mustContain: ['<h1'], starter: '<h1></h1>' }], why: 'Sharing is how builders show their work.' },
    { type: 'quiz', question: 'Which tag makes a link?', choices: ['a', 'p'], answer: 0, explain: 'The a tag makes links.' },
  ],
});
const plan = { title: 'Web start two', summary: 'Build and share web pages.', parts: [{ name: 'Week 1', goal: 'Links', lessons: [
  { title: 'What is a link', track: 'html', objective: 'Learn what a link does', practical: false, tools: [] },
  { title: 'Share your page', track: 'html', objective: 'Build and share a first page', practical: true, tools: ['scratch'] }] }] };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

describe('course builder', () => {
  let t: TestApp; let admin: string; let svc: CourseBuilderService; let seen: any[];
  const call = (m: 'GET' | 'POST' | 'PUT', p: string, token?: string, body?: unknown) => http(t.baseUrl, m, p, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    await t.db.query(`delete from courses where id <> 'web-start'`);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await call('POST', '/auth/login', undefined, { identifier: 'admin@example.com', password: PASSWORD })).body.accessToken;
    svc = t.app.get(CourseBuilderService); seen = [];
    (svc as any).cfg.aiServiceUrl = 'http://ai.test';
    svc.fetcher = (async (url: any, init: any) => {
      const body = JSON.parse(init.body); seen.push({ url: String(url), body });
      if (String(url).endsWith('/studio/plan')) return json({ plan });
      if (String(url).endsWith('/studio/prompt')) return json({ component: body.component, parts: [], system: 'SYSTEM', user: 'USER' });
      if (body.lesson_title === 'Share your page' && body.extra === 'FAIL') return json({ detail: 'nope' }, 502);
      return json({ lesson: lesson(body.lesson_title), review: { passed: true, attempts: 1 } });
    }) as any;
  });
  const make = () => call('POST', '/studio/courses', admin, { courseId: 'web-two', title: 'Web start two', goal: 'Build pages', band: 'all', level: 'beginner', weeks: 1, extra: 'Use cedi.' });

  it('plans a course, sends tools and creates a switched-off course row', async () => {
    const r = await make();
    expect(r.status).toBe(201);
    expect(r.body.items).toHaveLength(2);
    expect(r.body.items[1]).toMatchObject({ practical: true, tools: ['scratch'], status: 'todo' });
    const sent = seen[0].body;
    expect(sent.extra).toBe('Use cedi.');
    expect(sent.tools.map((x: any) => x.key)).toEqual(expect.arrayContaining(['scratch', 'github']));
    const c = await t.db.query(`select active, audience from courses where id = 'web-two'`);
    expect(c.rows[0]).toEqual({ active: false, audience: 'all' });
    expect((await make()).status).toBe(409);
  });

  it('waits for a sleeping AI service (free Render plan) instead of blaming the model', async () => {
    svc.wakeWaitMs = 10;
    let calls = 0; const health: string[] = [];
    svc.fetcher = (async (url: any) => {
      if (String(url).endsWith('/health')) { health.push('h'); return json({ ok: true }); }
      calls++;
      if (calls === 1) return new Response('<html>starting</html>', { status: 503 }); // Render's page while the service wakes
      return json({ plan });
    }) as any;
    expect((await make()).status).toBe(201);
    expect(calls).toBe(2); expect(health.length).toBeGreaterThan(0);
  });

  it('says what is wrong: still asleep, no model, or a wrong service key', async () => {
    svc.wakeWaitMs = 10;
    svc.fetcher = (async () => new Response('<html>down</html>', { status: 503 })) as any;
    expect((await make()).body.message).toContain('may still be starting');
    svc.fetcher = (async () => json({ detail: 'No model' }, 503)) as any;
    expect((await make()).body.message).toContain('model keys');
    svc.fetcher = (async () => json({ detail: 'bad key' }, 401)) as any;
    expect((await make()).body.message).toContain('AI_SERVICE_KEY');
  });

  it('only gives kids tools for a kids course', async () => {
    await call('POST', '/studio/courses', admin, { courseId: 'kids-one', title: 'Kids one', band: '7-12', weeks: 1 });
    const keys = seen[0].body.tools.map((x: any) => x.key);
    expect(keys).toContain('scratch'); expect(keys).not.toContain('github');
  });

  it('generates a lesson as a draft in the right course, with the review report', async () => {
    const p = (await make()).body;
    const r = await call('POST', `/studio/courses/${p.id}/items/${p.items[1].id}/generate`, admin);
    expect(r.status).toBe(200);
    expect(r.body.items[1]).toMatchObject({ status: 'drafted', review: { passed: true } });
    const lessonBody = seen.find((s) => s.url.endsWith('/studio/lesson')).body;
    expect(lessonBody).toMatchObject({ practical: true, prefer_tools: ['scratch'], lesson_title: 'Share your page' });
    const d = await call('GET', `/studio/drafts/${r.body.items[1].draftId}`, admin);
    expect(d.body.content.course).toBe('web-two');
    expect(d.body.origin).toBe('ai');
    expect(d.body.status).toBe('draft'); // never published by itself
  });

  it('passes earlier lesson titles so nothing repeats, records failures, and retries', async () => {
    const p = (await make()).body;
    await call('PUT', `/studio/courses/${p.id}/extra`, admin, { extra: 'FAIL' });
    const bad = await call('POST', `/studio/courses/${p.id}/items/${p.items[1].id}/generate`, admin);
    expect(bad.status).toBe(502);
    expect(seen.at(-1).body.earlier).toEqual(['What is a link']);
    const g = await call('GET', `/studio/courses/${p.id}`, admin);
    expect(g.body.items[1]).toMatchObject({ status: 'failed' });
    await call('PUT', `/studio/courses/${p.id}/extra`, admin, { extra: 'ok' });
    expect((await call('POST', `/studio/courses/${p.id}/items/${p.items[1].id}/generate`, admin)).status).toBe(200);
  });

  it('generate-all writes the rest in the background', async () => {
    const p = (await make()).body;
    const r = await call('POST', `/studio/courses/${p.id}/generate-all`, admin);
    expect(r.status).toBe(202); expect(r.body.started).toBe(2);
    for (let i = 0; i < 40; i++) { const g = await call('GET', `/studio/courses/${p.id}`, admin); if (!g.body.running) { expect(g.body.items.every((x: any) => x.status === 'drafted')).toBe(true); return; } await new Promise((s) => setTimeout(s, 100)); }
    throw new Error('did not finish');
  });

  it('shows the prompt without calling a model, and is admin-only', async () => {
    const p = (await make()).body;
    const r = await call('POST', `/studio/courses/${p.id}/prompt`, admin, { component: 'practical', itemId: p.items[1].id });
    expect(r.body.system).toBe('SYSTEM');
    expect(seen.at(-1).body).toMatchObject({ component: 'practical', practical: true, lesson_title: 'Share your page' });
    const parent = await registerParent(t.baseUrl, 'plain@example.com');
    expect((await call('GET', '/studio/courses', parent.accessToken)).status).toBe(403);
  });

  it('the AI service being off is a clear error', async () => {
    (svc as any).cfg.aiServiceUrl = '';
    expect((await make()).status).toBe(503);
  });
});
