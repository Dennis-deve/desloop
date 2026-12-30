import { ModulesService } from '../src/modules/modules.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture , contactFor } from './helpers';

describe('olympiads', () => {
  let t: TestApp; let admin: string;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    await t.db.query('truncate olympiads cascade');
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await call('POST', '/auth/login', undefined, { identifier: 'admin@example.com', password: PASSWORD })).body.accessToken;
    await call('PUT', '/studio/modules/olympiads', admin, { enabled: true });
    await t.app.get(ModulesService).reload();
  });
  const qs = [0, 1, 2].map((i) => ({ prompt: `Question ${i}?`, choices: ['A', 'B', 'C'], answer: i }));
  const make = (over: object = {}) => call('POST', '/olympiads', admin, { title: 'Spring Olympiad', division: '7-12', opensAt: new Date(Date.now() - 3600e3).toISOString(), closesAt: new Date(Date.now() + 3600e3).toISOString(), minutes: 20, published: true, questions: qs, ...over });

  it('keeps answers on the server, scores them, and shows a child no ranking', async () => {
    const id = (await make()).body.id;
    const kid = await studentFixture(t.baseUrl, 'p@example.com', 'kid_a');
    const list = (await call('GET', '/olympiads', kid.student.accessToken)).body;
    expect(list).toHaveLength(1);
    expect(list[0].state).toBe('open');
    const started = (await call('POST', `/olympiads/${id}/start`, kid.student.accessToken)).body;
    expect(JSON.stringify(started)).not.toMatch(/"answer"/);
    expect(started.questions).toHaveLength(3);
    const done = (await call('POST', `/olympiads/${id}/submit`, kid.student.accessToken, { answers: [0, 1, 0] })).body;
    expect(done).toMatchObject({ score: 2, maxScore: 3, late: false, band: null });
    expect(done.note).toMatch(/at least 8/);
    expect((await call('POST', `/olympiads/${id}/submit`, kid.student.accessToken, { answers: [0, 1, 2] })).status).toBe(409);
    expect((await call('GET', `/olympiads/${id}/leaderboard`, kid.student.accessToken)).status).toBe(403);
  });

  it('gives only the right age group access, and nothing before it opens or after it closes', async () => {
    const teens = (await make({ division: '13-17' })).body.id;
    const future = (await make({ opensAt: new Date(Date.now() + 3600e3).toISOString(), closesAt: new Date(Date.now() + 7200e3).toISOString() })).body.id;
    const past = (await make({ opensAt: new Date(Date.now() - 7200e3).toISOString(), closesAt: new Date(Date.now() - 3600e3).toISOString() })).body.id;
    const kid = await studentFixture(t.baseUrl, 'p2@example.com', 'kid_b');
    expect((await call('GET', '/olympiads', kid.student.accessToken)).body.map((o: any) => o.state).sort()).toEqual(['closed', 'soon']);
    expect((await call('POST', `/olympiads/${teens}/start`, kid.student.accessToken)).status).toBe(403);
    expect((await call('POST', `/olympiads/${future}/start`, kid.student.accessToken)).status).toBe(403);
    expect((await call('POST', `/olympiads/${past}/start`, kid.student.accessToken)).status).toBe(403);
  });

  it('scores a hand-in that is far too late as zero', async () => {
    const id = (await make()).body.id;
    const kid = await studentFixture(t.baseUrl, 'p3@example.com', 'kid_c');
    await call('POST', `/olympiads/${id}/start`, kid.student.accessToken);
    await t.db.query(`update olympiad_entries set started_at = now() - interval '2 hours'`);
    expect((await call('POST', `/olympiads/${id}/submit`, kid.student.accessToken, { answers: [0, 1, 2] })).body).toMatchObject({ score: 0, late: true });
  });

  it('gives a band once enough people finish, and an adult leaderboard shows only people who opted in', async () => {
    const id = (await make({ division: 'adult' })).body.id;
    const adults: string[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (await call('POST', '/auth/register', undefined, { email: `ad${i}@example.com`, ...contactFor(`ad${i}@example.com`), password: PASSWORD, displayName: `Adult ${i}`, role: 'adult_learner', confirmAdult: true })).body;
      adults.push(a.accessToken);
    }
    let last: any;
    for (let i = 0; i < 8; i++) {
      await call('POST', `/olympiads/${id}/start`, adults[i]);
      last = (await call('POST', `/olympiads/${id}/submit`, adults[i], { answers: i < 4 ? [0, 1, 2] : [0, 0, 0] })).body;
    }
    expect(last.band).toBeTruthy();
    expect(last.note).toBeNull();
    expect((await call('GET', `/olympiads/${id}/leaderboard`, adults[0])).body).toEqual([]);
    await call('PUT', '/notify/prefs', adults[0], { nudges: true, push: true, dailyCap: 3, quietStart: 20, quietEnd: 7, tzOffsetMin: 0, email: true, sms: false, phone: null, leaderboard: true });
    expect((await call('GET', `/olympiads/${id}/leaderboard`, adults[1])).body).toEqual([{ name: 'Adult 0', score: 3, maxScore: 3 }]);
  });

  it('rejects bad contests and lets only an admin manage them; questions lock once people start', async () => {
    expect((await make({ questions: [{ prompt: 'Q?', choices: ['a', 'b'], answer: 5 }, ...qs] })).status).toBe(400);
    expect((await make({ closesAt: new Date(Date.now() - 7200e3).toISOString() })).status).toBe(400);
    const kid = await studentFixture(t.baseUrl, 'p4@example.com', 'kid_d');
    expect((await call('POST', '/olympiads', kid.student.accessToken, {})).status).toBe(403);
    const id = (await make()).body.id;
    await call('POST', `/olympiads/${id}/start`, kid.student.accessToken);
    const r = await call('PUT', `/olympiads/${id}`, admin, { title: 'Changed', division: '7-12', opensAt: new Date(Date.now() - 3600e3).toISOString(), closesAt: new Date(Date.now() + 3600e3).toISOString(), minutes: 20, published: true, questions: qs });
    expect(r.status).toBe(409);
  });
});
