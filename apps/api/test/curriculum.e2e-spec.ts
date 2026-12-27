import { CourseBuilderService } from '../src/studio/course-builder.service';
import { TOOLS, toolsFor } from '../src/connect/environments';
import { CURRICULUM, defaultPrompt } from '../src/studio/curriculum';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb } from './helpers';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

describe('curriculum data', () => {
  it('is consistent: unique ids, real tools for the audience, prompts fit the builder', () => {
    expect(new Set(CURRICULUM.map((c) => c.id)).size).toBe(CURRICULUM.length);
    for (const path of ['kids', 'adult'] as const) {
      const mine = CURRICULUM.filter((c) => c.path === path || c.path === 'both');
      const pos = mine.map((c) => c.position);
      expect(new Set(pos).size).toBe(pos.length);
      expect(mine.filter((c) => c.free).map((c) => c.position)).toEqual([1]); // only the first course is free
    }
    for (const code of ['1.1', '1.2', '1.3', '1.4', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2', '6.1', '6.2']) expect(CURRICULUM.filter((c) => c.code === code)).toHaveLength(1); // the whole catalog document
    const bad: string[] = [];
    for (const c of CURRICULUM) {
      expect(c.weeks).toBeGreaterThanOrEqual(1); expect(c.weeks).toBeLessThanOrEqual(12);
      expect(c.id).toMatch(/^[a-z0-9-]{3,40}$/);
      expect(defaultPrompt(c).length).toBeLessThanOrEqual(2000);
      for (const wk of c.outline) {
        if (wk.tool === 'inapp') continue;
        expect(TOOLS.find((t) => t.key === wk.tool)).toBeTruthy();
        const band = c.band === 'all' ? '7-12' : c.band;
        if (!toolsFor(band).some((t) => t.key === wk.tool)) bad.push(`${c.id}:${wk.tool}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('curriculum in the app', () => {
  let t: TestApp; let admin: string; let svc: CourseBuilderService; let seen: any[];
  const call = (m: 'GET' | 'POST' | 'PUT' | 'DELETE', p: string, token?: string, body?: unknown) => http(t.baseUrl, m, p, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db); await t.db.query(`delete from courses where id <> 'web-start'`); await t.db.query('truncate curriculum_prompts');
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await call('POST', '/auth/login', undefined, { identifier: 'admin@example.com', password: PASSWORD })).body.accessToken;
    svc = t.app.get(CourseBuilderService); seen = [];
    (svc as any).cfg.aiServiceUrl = 'http://ai.test';
    svc.fetcher = (async (url: any, init: any) => {
      seen.push({ url: String(url), body: JSON.parse(init.body) });
      return json({ plan: { title: 'Game maker', summary: 'Build games with blocks.', parts: [{ name: 'Week 1', goal: 'Move', lessons: [{ title: 'Move a sprite', track: 'javascript', objective: 'Move a character', practical: true, tools: ['scratch'] }, { title: 'Jump', track: 'javascript', objective: 'Jump over things', practical: false, tools: [] }] }] } });
    }) as any;
  });

  it('shows the curriculum to everyone, with live marked only for switched-on courses', async () => {
    const r = await call('GET', '/curriculum');
    expect(r.status).toBe(200);
    expect(r.body.courses.length).toBe(CURRICULUM.length);
    const web = r.body.courses.find((c: any) => c.id === 'web-start');
    expect(web).toMatchObject({ live: true, free: true, weeks: 4 });
    expect(web.outline[0]).toMatchObject({ week: 1 });
    expect(r.body.courses.find((c: any) => c.id === 'game-maker').live).toBe(false);
    expect(r.body.courses.every((c: any) => !('prompt' in c))).toBe(true);
    expect(r.body.courses.find((c: any) => c.id === 'cat-visual-logic')).toMatchObject({ code: '1.1', ages: 'Ages 7 to 10', projects: expect.arrayContaining([expect.stringContaining('Maze')]) });
  });

  it('admin only: prompts can be read, edited, reset, and started in the builder', async () => {
    expect((await call('GET', '/studio/curriculum')).status).toBe(401);
    const kid = await registerParent(t.baseUrl, 'p@example.com');
    expect((await call('GET', '/studio/curriculum', kid.accessToken)).status).toBe(403);

    const list = (await call('GET', '/studio/curriculum', admin)).body.courses;
    const gm = list.find((c: any) => c.id === 'game-maker');
    expect(gm).toMatchObject({ custom: false, planId: null });
    expect(gm.prompt).toContain('Scratch');

    const edited = 'COURSE: Game maker. Use cedi prices in every example and keep each lesson under 15 minutes.';
    expect((await call('PUT', '/studio/curriculum/game-maker/prompt', admin, { body: 'short' })).status).toBe(400);
    expect((await call('PUT', '/studio/curriculum/nope-course/prompt', admin, { body: edited })).status).toBe(404);
    expect((await call('PUT', '/studio/curriculum/game-maker/prompt', admin, { body: edited })).status).toBe(200);
    expect((await call('GET', '/studio/curriculum', admin)).body.courses.find((c: any) => c.id === 'game-maker')).toMatchObject({ custom: true, prompt: edited });

    const started = await call('POST', '/studio/curriculum/game-maker/start', admin);
    expect(started.status).toBe(201);
    expect(seen[0].body).toMatchObject({ extra: edited, band: '7-12', weeks: 4 });
    const row = (await t.db.query(`select position, free, active, audience from courses where id = 'game-maker'`)).rows[0];
    expect(row).toMatchObject({ position: 2, free: false, active: false, audience: 'kids' });
    expect((await call('POST', '/studio/curriculum/game-maker/start', admin)).status).toBe(409); // already planned

    // editing again updates the existing plan's extra instructions
    const again = edited + ' Add a joke each week.';
    await call('PUT', '/studio/curriculum/game-maker/prompt', admin, { body: again });
    expect((await t.db.query(`select extra from course_plans where course_id = 'game-maker'`)).rows[0].extra).toBe(again);

    const reset = await call('DELETE', '/studio/curriculum/game-maker/prompt', admin);
    expect(reset.body.custom).toBe(false);
    expect(reset.body.prompt).toContain('WEEKLY PLAN');
  });
});
