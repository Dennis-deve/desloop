import { ContentService } from '../src/content/content.service';
import { PASSWORD, TestApp, createTestApp, http, resetDb, contactFor } from './helpers';

describe('pacing plans', () => {
  let t: TestApp;
  const call = (m: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  const clean = async () => { await resetDb(t.db); await t.db.query('truncate schools restart identity cascade'); await t.db.query(`delete from courses where id <> 'web-start'`); await t.app.get(ContentService).reload(); };
  afterAll(async () => { await clean(); await t.close(); });
  beforeEach(clean);
  const register = async (email: string, role: 'teacher' | 'school_admin') => (await call('POST', '/auth/register', undefined, { email, ...contactFor(email), password: PASSWORD, displayName: role, role })).body.accessToken as string;
  const ago = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

  async function setup() {
    const admin = await register('a@school.test', 'school_admin'); const teacher = await register('t@school.test', 'teacher');
    const school = (await call('POST', '/schools', admin, { name: 'Sunrise Academy' })).body; await t.db.query("update schools set status = 'approved'");
    await call('POST', `/schools/${school.id}/teachers`, admin, { email: 't@school.test' });
    const cls = (await call('POST', '/classes', teacher, { schoolId: school.id, name: 'Basic 3' })).body;
    const made = (await call('POST', `/classes/${cls.id}/students/bulk`, teacher, { schoolHoldsParentConsent: true, students: [{ displayName: 'Kofi Mensah', ageBand: '7-12' }, { displayName: 'Ama Owusu', ageBand: '7-12' }] })).body;
    const ids: string[] = [];
    for (const s of made.students) ids.push((await t.db.query('select id from users where username = $1', [s.username])).rows[0].id);
    // a six-lesson course, published the way the studio does it
    const course = 'pace-course';
    await t.db.query(`insert into courses (id, title, position, audience, free) values ($1, 'Pacing course', 1000, 'all', true)`, [course]);
    const author = (await t.db.query(`insert into users (email, display_name, role, password_hash) values ('author@example.com', 'Author', 'platform_admin', 'x') returning id`)).rows[0].id;
    const draft = (await t.db.query(`insert into lesson_drafts (author_id, track, status, content) values ($1, 'javascript', 'approved', '{}') returning id`, [author])).rows[0].id;
    const base = (await t.app.get(ContentService).lesson('js-first')).lesson;
    for (let i = 1; i <= 6; i++) await t.db.query(`insert into published_lessons (id, draft_id, content, published_by) values ($1, $2, $3, $4)`, [`pace-${i}`, draft, JSON.stringify({ ...base, id: `pace-${i}`, title: `Pace lesson ${i}`, course, order: 100 + i }), author]);
    await t.app.get(ContentService).reload();
    const catalog = (await t.app.get(ContentService).catalog()).lessons;
    const lessons = catalog.filter((l) => l.course === course).sort((a, b) => a.order - b.order);
    return { teacher, cls, ids, course, lessons };
  }

  it('is for the class teacher only, and lists courses to choose from', async () => {
    const { teacher, cls } = await setup(); const other = await register('t2@school.test', 'teacher');
    expect((await call('GET', `/classes/${cls.id}/pacing`, other)).status).toBe(404);
    expect((await call('GET', `/classes/${cls.id}/pacing`)).status).toBe(401);
    const none = (await call('GET', `/classes/${cls.id}/pacing`, teacher)).body;
    expect(none.plan).toBeNull();
    expect(none.courses.length).toBeGreaterThan(0);
  });

  it('spreads a course over weeks, sets a week as homework once, and shows whether the class keeps up', async () => {
    const { teacher, cls, ids, course, lessons } = await setup();
    expect((await call('PUT', `/classes/${cls.id}/pacing`, teacher, { course: 'no-such-course', startDate: ago(14), perWeek: 2 })).status).toBe(400);
    expect((await call('PUT', `/classes/${cls.id}/pacing`, teacher, { course, startDate: ago(14), perWeek: 9 })).status).toBe(400);
    // began 14 days ago: week 1 and 2 are over, week 3 is this week
    const v = (await call('PUT', `/classes/${cls.id}/pacing`, teacher, { course, startDate: ago(14), perWeek: 2 })).body;
    expect(v.plan).toMatchObject({ course, perWeek: 2, totalLessons: lessons.length, totalWeeks: Math.ceil(lessons.length / 2) });
    expect(v.weeks[0].lessons.map((l: any) => l.id)).toEqual(lessons.slice(0, 2).map((l) => l.id));
    expect(v.weeks.slice(0, 3).map((w: any) => w.state)).toEqual(['past', 'past', 'current']);
    expect(v.currentWeek).toBe(3);
    expect(v.behind).toEqual([1, 2]); // nobody has finished anything yet
    expect(v.advice).toContain('weeks 1, 2');
    // the class finishes week 1's lessons: week 1 is no longer behind
    for (const l of lessons.slice(0, 2)) for (const id of ids) await t.db.query(`insert into lesson_progress (id, student_id, lesson_id, completed, client_updated_at) values (gen_random_uuid(), $1, $2, true, now())`, [id, l.id]);
    const v2 = (await call('GET', `/classes/${cls.id}/pacing`, teacher)).body;
    expect(v2.weeks[0]).toMatchObject({ rate: 100, behind: false });
    expect(v2.behind).toEqual([2]);
    // set week 3 as homework: due at the end of the week; again does nothing new
    const a = (await call('POST', `/classes/${cls.id}/pacing/weeks/3/assign`, teacher)).body;
    expect(a).toMatchObject({ week: 3, assigned: 2, skipped: 0 });
    const rows = (await t.db.query(`select lesson_id, due_on::text, note from assignments where class_id = $1 order by lesson_id`, [cls.id])).rows;
    expect(rows.map((r) => r.lesson_id).sort()).toEqual(lessons.slice(4, 6).map((l) => l.id).sort());
    expect(rows[0].note).toBe('Week 3 of the plan');
    expect((await call('POST', `/classes/${cls.id}/pacing/weeks/3/assign`, teacher)).body).toMatchObject({ assigned: 0, skipped: 2 });
    expect((await call('POST', `/classes/${cls.id}/pacing/weeks/99/assign`, teacher)).status).toBe(404);
    // a week in the past is due today, not in the past
    const late = (await call('POST', `/classes/${cls.id}/pacing/weeks/2/assign`, teacher)).body;
    expect(late.dueOn).toBe(ago(0));
    // removing the plan keeps the homework already set
    expect((await call('DELETE', `/classes/${cls.id}/pacing`, teacher)).body).toEqual({ removed: true });
    expect((await call('GET', `/classes/${cls.id}/pacing`, teacher)).body.plan).toBeNull();
    expect((await t.db.query('select count(*)::int n from assignments where class_id = $1', [cls.id])).rows[0].n).toBe(4);
  });

  it('knows when the plan has not started and when it is finished', async () => {
    const { teacher, cls, course, lessons } = await setup();
    const future = (await call('PUT', `/classes/${cls.id}/pacing`, teacher, { course, startDate: ago(-10), perWeek: 5 })).body;
    expect(future).toMatchObject({ notStarted: true, finished: false, behind: [] });
    const over = (await call('PUT', `/classes/${cls.id}/pacing`, teacher, { course, startDate: ago(7 * Math.ceil(lessons.length / 5) + 7), perWeek: 5 })).body;
    expect(over).toMatchObject({ finished: true, currentWeek: null });
  });
});
