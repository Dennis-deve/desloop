import { ModulesService } from '../src/modules/modules.service';
import { ProjectsService } from '../src/projects/projects.service';
import { parseProjectUrl } from '../src/projects/project-url';
import { lessonSchema } from '../src/content/content.types';
import { TOOLS } from '../src/connect/environments';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture , contactFor } from './helpers';

const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('project links', () => {
  it('accepts only the right shape for each tool', () => {
    expect(parseProjectUrl('scratch', 'https://scratch.mit.edu/projects/123456789/')).toMatchObject({ ok: true, url: 'https://scratch.mit.edu/projects/123456789', verify: 'scratch', ref: '123456789' });
    expect(parseProjectUrl('github', 'https://github.com/ama/site')).toMatchObject({ ok: true, ref: 'ama/site' });
    expect(parseProjectUrl('hf-spaces', 'https://huggingface.co/spaces/ama/demo')).toMatchObject({ ok: true, ref: 'ama/demo' });
    expect(parseProjectUrl('scratch', 'https://evil.example/projects/123456789').ok).toBe(false);
    expect(parseProjectUrl('scratch', 'http://scratch.mit.edu/projects/123456789').ok).toBe(false);
    expect(parseProjectUrl('github', 'https://user:pw@github.com/a/b').ok).toBe(false);
    expect(parseProjectUrl('github', 'https://github.com.evil.example/a/b').ok).toBe(false);
    expect(parseProjectUrl('github', 'javascript:alert(1)').ok).toBe(false);
    expect(parseProjectUrl('tryhackme', 'https://tryhackme.com/room/x').ok).toBe(false);
  });
  it('gives every tool a guide and a start link', () => {
    for (const t of TOOLS) { expect(t.guide?.length).toBeGreaterThanOrEqual(3); expect(t.newProjectUrl).toMatch(/^(https:\/\/|\/learn\/)/); expect(t.shareHint).toBeTruthy(); }
  });
  it('practical steps must offer something a 7-year-old can use', () => {
    const base = { id: 'p', title: 'P', track: 'html', order: 1, minutes: 5, realLife: { whatItIs: 'A thing that does stuff', whatItDoes: 'It does many things for you', whereUsed: ['phones', 'games'], youCouldBuild: 'A small game of your own' } };
    const step = (tool: string) => ({ type: 'practical', title: 'Make', brief: 'Make a small project and share it.', options: [{ tool, steps: ['Open the tool', 'Make the thing'], deliverable: 'A link' }], why: 'Real projects show what you can do.' });
    expect(lessonSchema.safeParse({ ...base, steps: [step('scratch')] }).success).toBe(true);
    expect(lessonSchema.safeParse({ ...base, steps: [step('inapp')] }).success).toBe(true);
    expect(lessonSchema.safeParse({ ...base, steps: [step('codespaces')] }).success).toBe(false);
    expect(lessonSchema.safeParse({ ...base, steps: [step('nonsense')] }).success).toBe(false);
  });
});

describe('projects', () => {
  let t: TestApp;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    await t.db.query('delete from showcase_projects');
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await call('POST', '/auth/login', undefined, { identifier: 'admin@example.com', password: PASSWORD })).body.accessToken;
    await call('PUT', '/studio/modules/integrations', admin, { enabled: true });
    await t.app.get(ModulesService).reload();
    t.app.get(ProjectsService).fetcher = (async (u: any) => {
      const url = String(u);
      if (url.includes('/projects/404')) return jsonRes({}, 404);
      if (url.includes('api.scratch.mit.edu')) return jsonRes({ title: 'My game', author: { username: 'kid' }, public: true });
      if (url.includes('api.github.com') && url.includes('secret')) return jsonRes({ private: true });
      if (url.includes('api.github.com')) return jsonRes({ full_name: 'ama/site', description: 'My site', language: 'HTML', pushed_at: '2026-12-01' });
      return jsonRes({}, 500);
    }) as any;
  });

  it('a child submits a Scratch project, it is verified, and the parent is told', async () => {
    const kid = await studentFixture(t.baseUrl, 'p1@example.com', 'kid_one');
    const r = await call('POST', '/projects', kid.student.accessToken, { tool: 'scratch', title: 'My game', url: 'https://scratch.mit.edu/projects/123456789', lessonId: 'html-basics', stepIndex: 2 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ kind: 'link', verified: true });
    // Submitting the same step again updates rather than duplicates.
    await call('POST', '/projects', kid.student.accessToken, { tool: 'scratch', title: 'My game v2', url: 'https://scratch.mit.edu/projects/123456790', lessonId: 'html-basics', stepIndex: 2 });
    const mine = await call('GET', '/projects', kid.student.accessToken);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].title).toBe('My game v2');
    const n = await t.db.query(`select title, body from notifications where kind = 'project'`);
    expect(n.rowCount).toBe(1);
    expect(n.rows[0].title).toMatch(/made something/);
    const seen = await call('GET', `/projects/children/${kid.student.user?.id ?? (await t.db.query(`select id from users where username = 'kid_one'`)).rows[0].id}`, kid.parent.accessToken);
    expect(seen.status).toBe(200);
    expect(seen.body.projects[0].verified).toBe(true);
  });

  it('the practical-feedback agent comments when the AI is on, and never blocks saving when it is not', async () => {
    const kid = await studentFixture(t.baseUrl, 'pf@example.com', 'kid_fb');
    const svc = t.app.get(ProjectsService);
    const cfg = (svc as any).cfg; cfg.aiServiceUrl = 'http://ai.test';
    const bodies: any[] = [];
    svc.fetcher = (async (u: any, init: any) => { bodies.push({ u: String(u), b: init?.body && JSON.parse(init.body) }); return jsonRes({ text: 'Nice clear heading! Try a second paragraph.', degraded: false }); }) as any;
    const lessonId = 'html-intro'; const stepIndex = (await import('../src/content/lessons')).LESSONS.find((l) => l.id === lessonId)!.steps.findIndex((s: any) => s.type === 'practical');
    const r = await call('POST', '/projects', kid.student.accessToken, { tool: 'inapp', title: 'About me', code: '<h1>About me</h1><p>Hi</p>', lessonId, stepIndex });
    expect(r.body.feedback).toMatch(/clear heading/);
    expect(bodies[0].u).toMatch(/practical\/feedback$/);
    expect(bodies[0].b.brief).toMatch(/small project/);
    expect(bodies[0].b.student_ref).not.toMatch(/-/); // a pseudonym, never the user id
    svc.fetcher = (async () => { throw new Error('down'); }) as any;
    const r2 = await call('POST', '/projects', kid.student.accessToken, { tool: 'inapp', title: 'Again', code: '<h1>Again</h1>', lessonId, stepIndex });
    expect(r2.status).toBe(201); expect(r2.body.feedback).toBeNull();
    cfg.aiServiceUrl = '';
  });

  it('refuses missing projects, private repos, wrong links and tools for the wrong age', async () => {
    const kid = await studentFixture(t.baseUrl, 'p2@example.com', 'kid_two');
    const tok = kid.student.accessToken;
    expect((await call('POST', '/projects', tok, { tool: 'scratch', title: 'Nope', url: 'https://scratch.mit.edu/projects/404' })).status).toBe(400);
    expect((await call('POST', '/projects', tok, { tool: 'scratch', title: 'Nope', url: 'https://evil.example/projects/123456789' })).status).toBe(400);
    expect((await call('POST', '/projects', tok, { tool: 'github', title: 'Nope', url: 'https://github.com/a/b' })).status).toBe(403); // 13+ only
    expect((await call('POST', '/projects', kid.parent.accessToken, { tool: 'scratch', title: 'Nope', url: 'https://scratch.mit.edu/projects/123456789' })).status).toBe(403);
  });

  it('saves in-app code, and an unreachable checker never blocks a learner', async () => {
    const kid = await studentFixture(t.baseUrl, 'p3@example.com', 'kid_three');
    const tok = kid.student.accessToken;
    const code = await call('POST', '/projects', tok, { tool: 'inapp', title: 'Hello page', code: '<h1>Hello</h1>', lessonId: 'html-basics', stepIndex: 1 });
    expect(code.body).toMatchObject({ kind: 'code' });
    t.app.get(ProjectsService).fetcher = (async () => { throw new Error('offline'); }) as any;
    const link = await call('POST', '/projects', tok, { tool: 'makecode-arcade', title: 'Arcade', url: 'https://arcade.makecode.com/_AbC12345xyz' });
    expect(link.body).toMatchObject({ kind: 'link', verified: false });
  });

  it('adults connect GitHub, a private repo is refused, and they can share a showcase page', async () => {
    const a = (await call('POST', '/auth/register', undefined, { email: 'ama@example.com', ...contactFor('ama@example.com'), password: PASSWORD, displayName: 'Ama Mensah', role: 'adult_learner', confirmAdult: true })).body;
    const tok = a.accessToken;
    expect((await call('POST', '/projects', tok, { tool: 'github', title: 'Secret', url: 'https://github.com/ama/secret' })).status).toBe(400);
    const ok = await call('POST', '/projects', tok, { tool: 'github', title: 'My site', url: 'https://github.com/ama/site' });
    expect(ok.body.verified).toBe(true);
    expect((await call('GET', '/projects/showcase/' + 'a'.repeat(24))).status).toBe(404);
    const on = await call('PUT', '/projects/share', tok, { enabled: true });
    expect(on.body.enabled).toBe(true);
    const page = await call('GET', `/projects/showcase/${on.body.token}`);
    expect(page.status).toBe(200);
    expect(page.body.owner).toBe('Ama');
    expect(page.body.projects[0]).toMatchObject({ title: 'My site', verified: true });
    await call('PUT', '/projects/share', tok, { enabled: false });
    expect((await call('GET', `/projects/showcase/${on.body.token}`)).status).toBe(404);
  });

  it('only a linked parent can open or share a child\'s projects, and the page never names the child', async () => {
    const kid = await studentFixture(t.baseUrl, 'p4@example.com', 'kid_four');
    const other = await studentFixture(t.baseUrl, 'p5@example.com', 'kid_five');
    const id = (await t.db.query(`select id from users where username = 'kid_four'`)).rows[0].id;
    await call('POST', '/projects', kid.student.accessToken, { tool: 'inapp', title: 'Hello page', code: '<h1>Hello</h1>' });
    expect((await call('GET', `/projects/children/${id}`, other.parent.accessToken)).status).toBe(403);
    expect((await call('PUT', `/projects/children/${id}/share`, other.parent.accessToken, { enabled: true })).status).toBe(403);
    expect((await call('PUT', '/projects/share', kid.student.accessToken, { enabled: true })).status).toBe(403); // a child cannot switch it on
    const on = await call('PUT', `/projects/children/${id}/share`, kid.parent.accessToken, { enabled: true });
    const page = await call('GET', `/projects/showcase/${on.body.token}`);
    expect(page.body.owner).toBe('A desloop learner');
    expect(JSON.stringify(page.body)).not.toMatch(/kid_four/);
    const list = await call('GET', '/projects/children', kid.parent.accessToken);
    expect(list.body[0].projects).toBe(1);
  });
});
