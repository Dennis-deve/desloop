import { AssistantsService } from '../src/assistants/assistants.service';
import { PASSWORD, TestApp, createChild, createTestApp, http, loginStudent, nowIso, registerParent, resetDb, uuid , contactFor } from './helpers';

describe('classroom: homework, messages, insights, reports', () => {
  let t: TestApp; let ai: AssistantsService; let sent: any[];
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); ai = t.app.get(AssistantsService); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.db); await t.db.query('truncate schools restart identity cascade'); });
  const register = async (email: string, role: 'teacher' | 'school_admin') => (await call('POST', '/auth/register', undefined, { email, ...contactFor(email), password: PASSWORD, displayName: role === 'teacher' ? 'Mr Mensah' : 'Head', role })).body.accessToken as string;

  async function setup() {
    const admin = await register('admin@school.test', 'school_admin'); const teacher = await register('teacher@school.test', 'teacher');
    const school = (await call('POST', '/schools', admin, { name: 'Sunrise Academy' })).body; await t.db.query("update schools set status = 'approved'");
    await call('POST', `/schools/${school.id}/teachers`, admin, { email: 'teacher@school.test' });
    const cls = (await call('POST', '/classes', teacher, { schoolId: school.id, name: 'Basic 6' })).body;
    const parent = await registerParent(t.baseUrl, 'parent@example.com');
    const child = await createChild(t.baseUrl, parent.accessToken, 'amina_k');
    const kid = await loginStudent(t.baseUrl, child.username, child.password);
    await call('POST', `/children/${child.id}/classes`, parent.accessToken, { code: cls.joinCode });
    return { admin, teacher, school, cls, parent: parent.accessToken, kid: kid.accessToken, childId: child.id as string };
  }
  const finish = (token: string) => call('POST', '/sync/push', token, { deviceId: 'd1', changes: [{ changeId: uuid(), entity: 'lesson_progress', op: 'upsert', id: uuid(), clientUpdatedAt: nowIso(), data: { lessonId: 'html-intro', furthestStep: 5, completed: true } }] });

  it('homework: set by the class teacher, seen by child and parent, done when the lesson is done', async () => {
    const s = await setup();
    const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    expect((await call('POST', `/classes/${s.cls.id}/assignments`, s.teacher, { lessonId: 'nope' })).status).toBe(400);
    expect((await call('POST', `/classes/${s.cls.id}/assignments`, s.teacher, { lessonId: 'html-intro', dueOn: '2020-01-01' })).status).toBe(400);
    const other = await register('t2@school.test', 'teacher');
    expect((await call('POST', `/classes/${s.cls.id}/assignments`, other, { lessonId: 'html-intro' })).status).toBe(404); // not their class
    expect((await call('POST', `/classes/${s.cls.id}/assignments`, s.teacher, { lessonId: 'html-intro', dueOn: tomorrow, note: 'Do it before Friday' })).status).toBe(201);
    const mine = await call('GET', '/me/classroom', s.kid);
    expect(mine.body.children[0].homework[0]).toMatchObject({ lessonId: 'html-intro', done: false, className: 'Basic 6', note: 'Do it before Friday' });
    const note = await call('GET', '/notifications', s.parent);
    expect(JSON.stringify(note.body)).toContain('New homework in Basic 6');
    expect((await call('GET', '/me/classroom', s.parent)).body.children[0].name).toBe('Amina');
    let list = (await call('GET', `/classes/${s.cls.id}/assignments`, s.teacher)).body;
    expect(list.assignments[0]).toMatchObject({ done: 0, total: 1, overdue: false });
    await finish(s.kid);
    list = (await call('GET', `/classes/${s.cls.id}/assignments`, s.teacher)).body;
    expect(list.assignments[0]).toMatchObject({ done: 1, waiting: [] });
    expect((await call('GET', '/me/classroom', s.kid)).body.children[0].homework[0].done).toBe(true);
    await call('POST', `/assignments/${list.assignments[0].id}/archive`, s.teacher);
    expect((await call('GET', '/me/classroom', s.kid)).body.children[0].homework).toHaveLength(0);
  });

  it('class messages reach the parent and child; other parents see nothing', async () => {
    const s = await setup();
    expect((await call('POST', `/classes/${s.cls.id}/posts`, s.teacher, { body: 'Bring your laptops on Monday' })).status).toBe(201);
    expect((await call('GET', '/me/classroom', s.kid)).body.children[0].posts[0].body).toBe('Bring your laptops on Monday');
    expect(JSON.stringify((await call('GET', '/notifications', s.parent)).body)).toContain('Message from Basic 6');
    const stranger = await registerParent(t.baseUrl, 'other@example.com');
    expect((await call('GET', '/me/classroom', stranger.accessToken)).body.children).toEqual([]);
  });

  it('insights tell the teacher who is quiet and what to do', async () => {
    const s = await setup();
    const r = (await call('GET', `/classes/${s.cls.id}/insights`, s.teacher)).body;
    expect(r).toMatchObject({ students: 1, activeThisWeek: 0, quiet: ['Amina'] });
    expect(r.tips.join(' ')).toContain('No homework is set');
    await finish(s.kid);
    expect((await call('GET', `/classes/${s.cls.id}/insights`, s.teacher)).body.activeThisWeek).toBe(1);
  });

  it('term report: numbers from the system, the teacher\'s own comment, an AI draft that sees no surname', async () => {
    const s = await setup(); await finish(s.kid);
    const url = `/classes/${s.cls.id}/students/${s.childId}/report?term=Term%201`;
    const r = (await call('GET', url, s.teacher)).body;
    expect(r).toMatchObject({ school: 'Sunrise Academy', className: 'Basic 6', term: 'Term 1', lessonsCompleted: 1, comment: '' });
    await call('PUT', url, s.teacher, { body: 'Amina is doing well.' });
    expect((await call('GET', url, s.teacher)).body.comment).toBe('Amina is doing well.');
    (ai as any).cfg.aiServiceUrl = 'http://ai.test'; sent = [];
    ai.fetcher = (async (u: any, init: any) => { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ text: 'Draft comment.', source: 'x' }), { status: 200 }); }) as any;
    const d = await call('POST', `/classes/${s.cls.id}/students/${s.childId}/report/suggest`, s.teacher);
    expect(d.body.text).toBe('Draft comment.');
    expect(sent[0].material).toContain('Lessons completed: 1');
    expect(sent[0].material).not.toMatch(/parent@|example\.com/);
    (ai as any).cfg.aiServiceUrl = '';
    const other = await register('t2@school.test', 'teacher');
    expect((await call('GET', url, other)).status).toBe(404);
  });

  it('school insights are for the school admin only', async () => {
    const s = await setup();
    const r = (await call('GET', `/schools/${s.school.id}/insights`, s.admin)).body;
    expect(r.totals).toMatchObject({ classes: 1, learners: 1 });
    expect(r.classes[0]).toMatchObject({ name: 'Basic 6', teacher: 'Mr Mensah', students: 1 });
    expect((await call('GET', `/schools/${s.school.id}/insights`, s.teacher)).status).toBe(403);
    const admin2 = await register('admin2@school.test', 'school_admin');
    expect((await call('GET', `/schools/${s.school.id}/insights`, admin2)).status).toBe(404);
  });
});
