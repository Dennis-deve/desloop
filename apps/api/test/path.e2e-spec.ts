import { ContentService } from '../src/content/content.service';
import { PASSWORD, TestApp, createTestApp, http, resetDb, studentFixture, uuid, nowIso , contactFor } from './helpers';

describe('course path', () => {
  let t: TestApp;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.db.query(`delete from courses where id <> 'web-start'`); await t.close(); });
  beforeEach(async () => { await resetDb(t.db); await t.db.query(`delete from courses where id <> 'web-start'`); });

  /** A second, paid course with one lesson, made the way the studio makes them. */
  async function paidCourse(id: string, position: number, audience = 'all') {
    await t.db.query(`insert into courses (id, title, position, audience, free) values ($1, $2, $3, $4, false)`, [id, `Course ${id}`, position, audience]);
    const author = (await t.db.query(`insert into users (email, display_name, role, password_hash) values ($1, 'Author', 'platform_admin', 'x') returning id`, [`a-${id}@example.com`])).rows[0].id;
    const draft = (await t.db.query(`insert into lesson_drafts (author_id, track, status, content) values ($1, 'javascript', 'approved', '{}') returning id`, [author])).rows[0].id;
    const base = (await t.app.get(ContentService).lesson('js-first')).lesson;
    await t.db.query(`insert into published_lessons (id, draft_id, content, published_by) values ($1, $2, $3, $4)`, [`${id}-1`, draft, JSON.stringify({ ...base, id: `${id}-1`, course: id, order: 50 + position }), author]);
    await t.app.get(ContentService).reload();
  }
  const finish = async (studentId: string, ...lessons: string[]) => {
    for (const l of lessons) await t.db.query(`insert into lesson_progress (id, student_id, lesson_id, furthest_step, completed, client_updated_at) values ($1, $2, $3, 3, true, now())`, [uuid(), studentId, l]);
  };

  it('puts tool courses on a separate shelf that is open in any order, for the right ages, behind a subscription', async () => {
    await paidCourse('tool-scratch', 1000);
    await t.db.query(`update courses set kind = 'tool', tool_key = 'scratch' where id = 'tool-scratch'`);
    await paidCourse('tool-tryhackme', 1001);
    await t.db.query(`update courses set kind = 'tool', tool_key = 'tryhackme' where id = 'tool-tryhackme'`);
    const { student } = await studentFixture(t.baseUrl);
    const v = (await call('GET', '/path', student.accessToken)).body;
    expect(v.courses.map((c: any) => c.id)).toEqual(['web-start']); // not in the fixed order
    expect(v.tools.map((c: any) => c.id)).toEqual(['tool-scratch']); // adult-only tool is not shown to a child
    expect(v.tools[0].lock).toBe('payment_required');
    const closed = await call('GET', '/content/lessons/tool-scratch-1', student.accessToken);
    expect(closed.status).toBe(403);
    expect(closed.body.code).toBe('payment_required');
  });

  it('keeps a child on the fixed order, then asks for a subscription after the free course', async () => {
    await paidCourse('build-more', 2);
    const { parent, student } = await studentFixture(t.baseUrl);
    const sid = student.user.id;

    const first = (await call('GET', '/path', student.accessToken)).body;
    expect(first.mode).toBe('fixed');
    expect(first.courses.map((c: any) => [c.id, c.status, c.lock])).toEqual([['web-start', 'current', null], ['build-more', 'locked', 'finish_previous']]);

    // The free course opens; the next one is closed, and the server says why.
    expect((await call('GET', '/content/lessons/html-intro', student.accessToken)).status).toBe(200);
    const closed = await call('GET', '/content/lessons/build-more-1', student.accessToken);
    expect(closed.status).toBe(403);
    expect(closed.body.code).toBe('finish_previous');

    // Forging progress for a locked lesson is refused, so the child cannot skip ahead through sync.
    const forged = await call('POST', '/sync/push', student.accessToken, { deviceId: 'dev-a', changes: [{ changeId: uuid(), entity: 'lesson_progress', op: 'upsert', id: uuid(), clientUpdatedAt: nowIso(), data: { lessonId: 'build-more-1', furthestStep: 3, completed: true } }] });
    expect(forged.body.results[0]).toMatchObject({ status: 'rejected', reason: 'forbidden' });

    // Free course finished: the next course is now current but needs payment.
    await finish(sid, 'html-intro', 'css-colors', 'js-first');
    const after = (await call('GET', '/path', student.accessToken)).body;
    expect(after.courses[0].status).toBe('complete');
    expect(after.courses[1]).toMatchObject({ id: 'build-more', status: 'current', lock: 'payment_required' });
    const pay = await call('GET', '/content/lessons/build-more-1', student.accessToken);
    expect([pay.status, pay.body.code]).toEqual([403, 'payment_required']);
    expect((await call('GET', '/content/lessons/html-intro', student.accessToken)).status).toBe(200); // finished lessons stay open
    const cat = (await call('GET', '/content/catalog', student.accessToken)).body.lessons.find((l: any) => l.id === 'build-more-1');
    expect(cat.locked).toBe('payment_required');

    // The parent subscribes: the lesson opens.
    await t.db.query(`insert into subscriptions (parent_id, plan_id, current_period_end) values ($1, 'family', now() + interval '30 days')`, [parent.user.id]);
    expect((await call('GET', '/content/lessons/build-more-1', student.accessToken)).status).toBe(200);
    // An expired subscription closes it again.
    await t.db.query(`update subscriptions set current_period_end = now() - interval '1 day'`);
    expect((await call('GET', '/content/lessons/build-more-1', student.accessToken)).status).toBe(403);
  });

  it('lets an adult choose the order but only study one course at a time', async () => {
    await paidCourse('course-b', 2);
    await paidCourse('course-c', 3);
    const reg = (await http(t.baseUrl, 'POST', '/auth/register', { body: { email: 'adult@example.com', ...contactFor('adult@example.com'), password: PASSWORD, displayName: 'Kojo Mensah', role: 'adult_learner', confirmAdult: true } })).body;
    const tok = reg.accessToken;
    expect((await call('GET', '/path', tok)).body.canChoose).toBe(true);

    // Chooses to do course-c before course-b
    const plan = await call('PUT', '/path/plan', tok, { courseIds: ['web-start', 'course-c', 'course-b'] });
    expect(plan.status).toBe(200);
    expect(plan.body.courses.map((c: any) => [c.id, c.status, c.lock])).toEqual([['web-start', 'current', null], ['course-c', 'locked', 'one_at_a_time'], ['course-b', 'locked', 'one_at_a_time']]);
    expect((await call('GET', '/content/lessons/course-c-1', tok)).body.code).toBe('one_at_a_time');
    expect((await call('PUT', '/path/plan', tok, { courseIds: ['nope'] })).status).toBe(400);

    await finish(reg.user.id, 'html-intro', 'css-colors', 'js-first');
    const next = (await call('GET', '/path', tok)).body;
    expect(next.courses.map((c: any) => [c.id, c.status])).toEqual([['web-start', 'complete'], ['course-c', 'current'], ['course-b', 'locked']]);
    expect(next.courses[1].lock).toBe('payment_required'); // the first course was free, this one is not

    // Adults pay for themselves
    await t.db.query(`insert into subscriptions (parent_id, plan_id, current_period_end) values ($1, 'solo', now() + interval '30 days')`, [reg.user.id]);
    expect((await call('GET', '/content/lessons/course-c-1', tok)).status).toBe(200);
    expect((await call('GET', '/content/lessons/course-b-1', tok)).body.code).toBe('one_at_a_time');
  });

  it('does not let a child set their own order, and only an admin edits courses', async () => {
    const { student, parent } = await studentFixture(t.baseUrl);
    expect((await call('PUT', '/path/plan', student.accessToken, { courseIds: ['web-start'] })).status).toBe(403);
    expect((await call('PUT', '/path/courses/new-one', parent.accessToken, { title: 'New one', position: 5 })).status).toBe(403);
  });
});
