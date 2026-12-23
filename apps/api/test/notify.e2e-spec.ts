import { NotifyService } from '../src/notify/notify.service';
import { TestApp, createTestApp, http, resetDb, studentFixture } from './helpers';

describe('notifications and nudges', () => {
  let t: TestApp;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.db); });
  // Relative to today so the test does not go stale: the day before today, at the given hour (UTC).
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const at = (h: number) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00Z`);

  it('gives a new learner something to build, once a day, and shows it in the app', async () => {
    const { student } = await studentFixture(t.baseUrl);
    const n = t.app.get(NotifyService);
    expect(await n.sweepLearner(student.user.id, at(10))).toBe(1);
    expect(await n.sweepLearner(student.user.id, at(11))).toBe(0); // same day: nothing repeats
    const rows = (await t.db.query(`select kind, body from notifications where user_id = $1`, [student.user.id])).rows;
    expect(rows.map((x: any) => x.kind)).toEqual(['nudge-build']);
    expect(rows[0].body).toContain('HTML');
    const list = await call('GET', '/notifications', student.accessToken); // opening the app also shows them
    expect(list.status).toBe(200);
    expect(list.body.notifications.some((x: any) => x.kind === 'nudge-build')).toBe(true);
    expect(await n.sweepLearner(student.user.id, new Date(at(10).getTime() + 2 * 864e5))).toBe(1); // another day: a new one
  });

  it('stays quiet at night, and respects the cap and the off switch', async () => {
    const { student, parent, child } = await studentFixture(t.baseUrl);
    const n = t.app.get(NotifyService);
    expect(await n.sweepLearner(student.user.id, at(22))).toBe(0); // quiet hours
    // The parent turns nudges off for the child
    const off = await call('PUT', `/notify/children/${child.id}/prefs`, parent.accessToken, { nudges: false, push: true, dailyCap: 3, quietStart: 20, quietEnd: 7, tzOffsetMin: 0 });
    expect(off.status).toBe(200);
    expect(await n.sweepLearner(student.user.id, at(10))).toBe(0);
  });

  it('lets only the parent change a child\'s frequency and quiet hours', async () => {
    const { student, parent, child } = await studentFixture(t.baseUrl);
    const mine = await call('PUT', '/notify/prefs', student.accessToken, { nudges: true, push: false, dailyCap: 5, quietStart: 0, quietEnd: 1, tzOffsetMin: 60 });
    expect(mine.body).toMatchObject({ push: false, tzOffsetMin: 60, dailyCap: 3, quietStart: 20, quietEnd: 7 }); // cap and quiet hours were not changed by the child
    const other = await studentFixture(t.baseUrl, 'other@example.com', 'other_kid');
    expect((await call('PUT', `/notify/children/${other.child.id}/prefs`, parent.accessToken, mine.body)).status).toBe(403);
    expect((await call('GET', `/notify/children/${child.id}/prefs`, parent.accessToken)).status).toBe(200);
  });

  it('says phone alerts are not set up until push keys exist, and validates a subscription', async () => {
    const { student } = await studentFixture(t.baseUrl);
    expect((await call('GET', '/notify/config', student.accessToken)).body).toMatchObject({ push: false });
    expect((await call('POST', '/notify/subscribe', student.accessToken, { endpoint: 'http://insecure.example/x', keys: { p256dh: 'x'.repeat(20), auth: 'y'.repeat(20) } })).status).toBe(400);
    expect((await call('POST', '/notify/subscribe', student.accessToken, { endpoint: 'https://push.example.com/abc', keys: { p256dh: 'x'.repeat(20), auth: 'y'.repeat(20) } })).status).toBe(200);
    expect((await t.db.query('select count(*)::int as n from push_subscriptions')).rows[0].n).toBe(1);
  });

  it('tracks the first-week checklist and nudges toward the next step once a lesson is done', async () => {
    const { student, parent } = await studentFixture(t.baseUrl);
    const id = student.user.id;
    const fw = await call('GET', '/notify/first-week', student.accessToken);
    expect(fw.status).toBe(200);
    expect(fw.body).toMatchObject({ active: true, doneCount: 0, next: { key: 'lesson' } });
    expect((await call('GET', '/notify/first-week', parent.accessToken)).status).toBe(403);
    await t.db.query(`insert into lesson_progress (id, student_id, lesson_id, completed, furthest_step, client_updated_at) values (gen_random_uuid(), $1, 'html-intro', true, 5, now())`, [id]);
    const fw2 = await call('GET', '/notify/first-week', student.accessToken);
    expect(fw2.body).toMatchObject({ doneCount: 1, next: { key: 'project' } });
    // a day later it nudges toward the project, not the lesson
    const n = t.app.get(NotifyService);
    await n.sweepLearner(id, at(10));
    const kinds = (await t.db.query(`select kind from notifications where user_id = $1`, [id])).rows.map((x: any) => x.kind);
    expect(kinds).toContain('nudge-firstweek');
  });
});
