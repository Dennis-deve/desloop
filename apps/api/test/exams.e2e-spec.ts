import { ContentService } from '../src/content/content.service';
import { ExamsService } from '../src/exams/exams.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb , contactFor } from './helpers';

describe('certification exams', () => {
  let t: TestApp; let admin: string; let svc: ExamsService; let content: ContentService;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); svc = t.app.get(ExamsService); content = t.app.get(ContentService); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
  });

  async function learner() {
    const r = await call('POST', '/auth/register', undefined, { email: 'ama@example.com', ...contactFor('ama@example.com'), password: PASSWORD, displayName: 'Ama Adult', role: 'adult_learner', confirmAdult: true });
    const id = r.body.user.id as string;
    const cat = await content.catalog();
    for (const l of cat.lessons.filter((x) => x.course === 'web-start')) await t.db.query(`insert into lesson_progress (id, student_id, lesson_id, completed, client_updated_at) values (gen_random_uuid(), $1, $2, true, now())`, [id, l.id]);
    return { token: r.body.accessToken as string, id };
  }
  const exam = (o: any = {}) => ({ id: 'web-basics', title: 'Web basics exam', courseId: 'web-start', questions: 3, minutes: 30, passPercent: 70, feeMinor: 0, ...o });

  it('free exam: server picks and grades, pass issues a certificate, answers never sent to the learner', async () => {
    const l = await learner();
    expect((await call('POST', '/admin/exams', admin, exam({ questions: 60 }))).status).toBe(400); // not enough quiz questions
    expect((await call('POST', '/admin/exams', admin, exam())).status).toBe(201);
    expect((await call('POST', '/admin/exams', l.token, exam({ id: 'x-exam' }))).status).toBe(403);
    const en = await call('POST', '/exams/web-basics/enter', l.token, {});
    expect(en.body.status).toBe('paid');
    expect((await call('POST', '/exams/web-basics/enter', l.token, {})).status).toBe(409);
    const s = await call('POST', `/exams/entries/${en.body.entryId}/start`, l.token);
    expect(s.body.questions).toHaveLength(3);
    expect(JSON.stringify(s.body)).not.toMatch(/"answer"|explain/);
    const picked = (await t.db.query('select picked from exam_entries where id = $1', [en.body.entryId])).rows[0].picked;
    const right: number[] = [];
    for (const p of picked) right.push(((await content.lesson(p.l)).lesson.steps[p.i] as any).answer);
    const done = await call('POST', `/exams/entries/${en.body.entryId}/submit`, l.token, { answers: right });
    expect(done.body).toMatchObject({ score: 100, passed: true, total: 3 });
    expect(done.body.certificate).toMatch(/^[A-Z0-9]{10}$/);
    expect((await call('GET', `/verify/${done.body.certificate}`)).body).toMatchObject({ valid: true, track: 'exam-web-basics' });
    expect((await call('POST', `/exams/entries/${en.body.entryId}/submit`, l.token, { answers: right })).status).toBe(409); // one sitting only
  });

  it('wrong answers fail, no certificate; unfinished course cannot enter', async () => {
    const l = await learner();
    await call('POST', '/admin/exams', admin, exam());
    const en = await call('POST', '/exams/web-basics/enter', l.token, {});
    await call('POST', `/exams/entries/${en.body.entryId}/start`, l.token);
    const picked = (await t.db.query('select picked from exam_entries where id = $1', [en.body.entryId])).rows[0].picked;
    const wrong: number[] = [];
    for (const p of picked) wrong.push((((await content.lesson(p.l)).lesson.steps[p.i] as any).answer + 1) % 2);
    const r = await call('POST', `/exams/entries/${en.body.entryId}/submit`, l.token, { answers: wrong });
    expect(r.body).toMatchObject({ passed: false, certificate: null });
    await t.db.query('delete from lesson_progress where student_id = $1', [l.id]);
    expect((await call('POST', '/exams/web-basics/enter', l.token, {})).status).toBe(403);
  });

  it('late submission is not counted', async () => {
    const l = await learner();
    await call('POST', '/admin/exams', admin, exam());
    const en = await call('POST', '/exams/web-basics/enter', l.token, {});
    await call('POST', `/exams/entries/${en.body.entryId}/start`, l.token);
    await t.db.query(`update exam_entries set started_at = now() - interval '2 hours' where id = $1`, [en.body.entryId]);
    const r = await call('POST', `/exams/entries/${en.body.entryId}/submit`, l.token, { answers: [0, 0, 0] });
    expect(r.body).toMatchObject({ passed: false, score: 0 });
  });

  it('paid exam: pending until Paystack confirms the right amount', async () => {
    const l = await learner();
    await call('POST', '/admin/exams', admin, exam({ feeMinor: 5000 }));
    const px: any = (svc as any).paystack;
    expect((await call('POST', '/exams/web-basics/enter', l.token, {})).status).toBe(503); // no key set
    Object.defineProperty(px, 'enabled', { get: () => true, configurable: true });
    let ref = ''; px.initialize = async (a: any) => { ref = a.reference; return { authorizationUrl: `https://pay.test/${a.reference}` }; };
    const en = await call('POST', '/exams/web-basics/enter', l.token, {});
    expect(en.body).toMatchObject({ status: 'pending', authorizationUrl: `https://pay.test/${ref}` });
    expect((await call('POST', `/exams/entries/${en.body.entryId}/start`, l.token)).status).toBe(409);
    px.verify = async () => ({ id: 1, status: 'success', reference: ref, amount: 100, currency: 'GHS' });
    expect((await call('POST', `/exams/verify/${ref}`, l.token)).body.status).toBe('pending'); // wrong amount
    px.verify = async () => ({ id: 1, status: 'success', reference: ref, amount: 5000, currency: 'GHS' });
    expect((await call('POST', `/exams/verify/${ref}`, l.token)).body.status).toBe('paid');
    expect((await call('POST', `/exams/entries/${en.body.entryId}/start`, l.token)).status).toBe(200);
    delete px.initialize; delete px.verify; delete (px as any).enabled;
  });
});
