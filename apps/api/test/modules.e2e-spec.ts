import { badgesOf, levelOf, streakOf, xpOf } from '../src/gamification/gamification.logic';
import { MODULES } from '../src/modules/registry';
import { ModulesService } from '../src/modules/modules.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture } from './helpers';

describe('gamification rules', () => {
  it('turns activity into XP and levels', () => {
    const a = { completedLessons: 1, stepsDone: 5, correctQuizzes: 1, activeDays: [] };
    expect(xpOf(a)).toBe(25 + 50 + 10);
    expect(levelOf(0)).toEqual({ level: 1, xpIntoLevel: 0, xpForNext: 100 });
    expect(levelOf(100).level).toBe(2);
    expect(levelOf(299).level).toBe(2);
    expect(levelOf(300)).toMatchObject({ level: 3, xpIntoLevel: 0, xpForNext: 300 });
  });

  it('counts streaks and forgives a missing today', () => {
    expect(streakOf([], '2026-12-16')).toEqual({ current: 0, best: 0 });
    expect(streakOf(['2026-12-14', '2026-12-15', '2026-12-16'], '2026-12-16')).toEqual({ current: 3, best: 3 });
    expect(streakOf(['2026-12-14', '2026-12-15'], '2026-12-16').current).toBe(2); // not yet today
    expect(streakOf(['2026-12-10', '2026-12-11'], '2026-12-16')).toEqual({ current: 0, best: 2 }); // broken
    expect(streakOf(['2026-12-01', '2026-12-03', '2026-12-04', '2026-12-05'], '2026-12-05').best).toBe(3);
  });

  it('awards badges only for real progress', () => {
    const none = badgesOf({ completedLessons: 0, stepsDone: 0, correctQuizzes: 0, activeDays: [] }, 0);
    expect(none.every((b) => !b.earned)).toBe(true);
    const some = badgesOf({ completedLessons: 3, stepsDone: 12, correctQuizzes: 3, activeDays: [] }, 7);
    expect(some.every((b) => b.earned)).toBe(true);
  });
});

describe('module registry and switches', () => {
  it('lists every branch once, and only built ones are real', () => {
    expect(new Set(MODULES.map((m) => m.key)).size).toBe(MODULES.length);
    expect(MODULES.length).toBeGreaterThanOrEqual(30);
    expect(MODULES.filter((m) => m.built).map((m) => m.key).sort()).toEqual(
      ['ai-mentor', 'ai-studio', 'billing', 'blockchain-lab', 'careers', 'circuit-lab', 'cloud-lab', 'code-studio', 'competitions', 'creator-studio', 'cyber-range', 'data-lab', 'design-studio', 'devops-lab', 'events', 'game-studio', 'gamification', 'iot-lab', 'learn', 'ml-lab', 'mobile-studio', 'network-sim', 'parents', 'product-studio', 'robotics', 'schools', 'simulation-lab', 'startup-studio', 'web-builder', 'xr-studio', 'ventures'].concat(['olympiads', 'integrations', 'server-languages', 'marketplace', 'referrals', 'social', 'clubs', 'market-agents', 'investors', 'talent']).sort(),
    );
  });

  describe('through the API', () => {
    let t: TestApp;
    let admin: string;
    let student: string;
    let parent: string;
    beforeAll(async () => { t = await createTestApp(); });
    afterAll(async () => { await t.close(); });
    beforeEach(async () => {
      await resetDb(t.db);
      const f = await studentFixture(t.baseUrl);
      student = f.student.accessToken;
      parent = f.parent.accessToken;
      const a = await registerParent(t.baseUrl, 'admin@example.com');
      await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
      admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
      await t.app.get(ModulesService).reload();
    });
    const toggle = (key: string, enabled: boolean, tk = admin) => http(t.baseUrl, 'PUT', `/studio/modules/${key}`, { token: tk, body: { enabled } });
    const mine = async (tk: string) => (await http(t.baseUrl, 'GET', '/modules', { token: tk })).body.map((m: any) => m.key);

    it('shows each role only the branches that are on and meant for them', async () => {
      expect(await mine(student)).toEqual(expect.arrayContaining(['learn', 'code-studio', 'ai-mentor', 'gamification']));
      expect(await mine(student)).not.toContain('schools');
      expect(await mine(parent)).toEqual(expect.arrayContaining(['parents', 'billing', 'schools']));
      expect(await mine(student)).not.toContain('social'); // built, but starts switched off
    });

    it('lets only a platform admin switch things, and never an unbuilt or core one', async () => {
      expect((await toggle('gamification', false, student)).status).toBe(403);
      MODULES.push({ key: 'future-test', name: 'Future', group: 'Labs', description: 'x', audience: ['student'], built: false, phase: 5 }); // nothing is unbuilt any more
      expect((await toggle('future-test', true)).status).toBe(409); // not built
      expect((await toggle('learn', false)).status).toBe(409); // core
      expect((await toggle('nonsense', false)).status).toBe(404);
      const list = (await http(t.baseUrl, 'GET', '/studio/modules', { token: admin })).body;
      expect(list.find((m: any) => m.key === 'future-test')).toMatchObject({ built: false, enabled: false });
      MODULES.pop();
    });

    it('switching a module off hides it and makes its endpoints answer 404, and on brings it back', async () => {
      expect((await http(t.baseUrl, 'GET', '/me/achievements', { token: student })).status).toBe(200);
      expect((await toggle('gamification', false)).body).toMatchObject({ enabled: false });
      expect(await mine(student)).not.toContain('gamification');
      expect((await http(t.baseUrl, 'GET', '/me/achievements', { token: student })).status).toBe(404);
      await toggle('gamification', true);
      expect((await http(t.baseUrl, 'GET', '/me/achievements', { token: student })).status).toBe(200);
    });

    it('guards mentor, schools and billing, but never the payment webhook', async () => {
      await toggle('ai-mentor', false); await toggle('schools', false); await toggle('billing', false);
      expect((await http(t.baseUrl, 'POST', '/mentor/ask', { token: student, body: { question: 'hi', agent: 'mentor' } })).status).toBe(404);
      expect((await http(t.baseUrl, 'GET', '/classes-preview?code=ABCDEFGH', { token: parent })).status).toBe(404);
      expect((await http(t.baseUrl, 'GET', '/billing/plans', { token: parent })).status).toBe(404);
      // The webhook has no module guard: Paystack must always be able to tell us about a payment that already happened.
      expect((await http(t.baseUrl, 'POST', '/billing/webhook', { body: {} })).status).not.toBe(404);
    });

    it('records who changed what', async () => {
      await toggle('gamification', false);
      const log = await t.db.query(`select action, meta from audit_log where action like 'module.%'`);
      expect(log.rows[0]).toMatchObject({ action: 'module.disable', meta: { key: 'gamification' } });
    });

    it('computes a learner’s achievements from real progress', async () => {
      const r = await http(t.baseUrl, 'GET', '/me/achievements', { token: student });
      expect(r.body).toMatchObject({ xp: 0, level: 1, streak: { current: 0, best: 0 } });
      expect(r.body.badges.every((b: any) => !b.earned)).toBe(true);
    });
  });
});
