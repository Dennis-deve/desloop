import { ContentService } from '../src/content/content.service';
import { LESSONS } from '../src/content/lessons';
import { DeletionService } from '../src/governance/deletion.service';
import { PASSWORD, TestApp, contactFor, createTestApp, http, registerParent, resetDb, studentFixture } from './helpers';

const { id: _id, order: _order, ...base } = LESSONS[0] as any;

describe('admin governance', () => {
  let t: TestApp; let admin: string; let adminId: string;
  const call = (m: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await resetDb(t.db); await t.db.query('truncate schools restart identity cascade'); await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    await t.db.query('truncate schools restart identity cascade');
    await t.db.query('delete from platform_settings');
    await t.app.get(ContentService).reload();
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    adminId = a.user.id;
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [adminId]);
    admin = (await call('POST', '/auth/login', undefined, { identifier: 'admin@example.com', password: PASSWORD })).body.accessToken;
  });

  it('is for platform admins only', async () => {
    const { parent } = await studentFixture(t.baseUrl);
    for (const p of ['/admin/ai/usage', '/admin/deletion-requests', '/admin/schools', '/studio/lessons']) {
      expect((await call('GET', p, parent.accessToken)).status).toBe(403);
      expect((await call('GET', p)).status).toBe(401);
    }
  });

  describe('AI usage and cost limits', () => {
    it('stops a child at the daily limit, counts calls, and the kill switch stops everyone', async () => {
      const { student } = await studentFixture(t.baseUrl);
      const set = (o: object) => call('PUT', '/admin/ai/limits', admin, { childDaily: 2, adultDaily: 10, globalDaily: 100, usdPerCall: 0.01, killSwitch: false, ...o });
      expect((await set({})).status).toBe(200);
      const ask = () => call('POST', '/mentor/ask', student.accessToken, { question: 'why is my page blank?', topic: 'html' });
      expect((await ask()).body.source).not.toBe('limit');
      expect((await ask()).body.source).not.toBe('limit');
      const third = (await ask()).body;
      expect(third).toMatchObject({ source: 'limit', degraded: true });
      expect(third.text).toContain('tomorrow');
      const rep = (await call('GET', '/admin/ai/usage', admin)).body;
      expect(rep.today.calls).toBe(2);
      expect(rep.today.estimatedUsd).toBe(0.02);
      expect(rep.byFeature[0]).toMatchObject({ feature: 'mentor', calls: 2 });
      expect(rep.topUsers[0].calls).toBe(2);
      // another child is not held back by the first one's limit
      await set({ childDaily: 5, killSwitch: true });
      expect((await ask()).body.source).toBe('limit'); // paused for everyone
      await set({ childDaily: 5, killSwitch: false });
      expect((await ask()).body.source).not.toBe('limit');
      expect((await t.db.query(`select count(*)::int n from audit_log where action = 'admin.ai_limits'`)).rows[0].n).toBe(3);
    });
    it('holds the whole platform to the global cap and rejects nonsense limits', async () => {
      const { student } = await studentFixture(t.baseUrl);
      await call('PUT', '/admin/ai/limits', admin, { childDaily: 50, adultDaily: 50, globalDaily: 1, usdPerCall: 0.002, killSwitch: false });
      const ask = () => call('POST', '/mentor/ask', student.accessToken, { question: 'help', topic: 'html' });
      expect((await ask()).body.source).not.toBe('limit');
      expect((await ask()).body.text).toContain('very busy');
      expect((await call('PUT', '/admin/ai/limits', admin, { childDaily: -1, adultDaily: 1, globalDaily: 1, usdPerCall: 0, killSwitch: false })).status).toBe(400);
      expect((await call('PUT', '/admin/ai/limits', admin, { childDaily: 1, adultDaily: 1, globalDaily: 1, usdPerCall: 0, killSwitch: false, extra: 1 })).status).toBe(400);
    });
  });

  describe('data-deletion queue', () => {
    const adult = async () => {
      const email = 'kojo@example.com';
      const r = await call('POST', '/auth/register', undefined, { email, ...contactFor(email), password: PASSWORD, displayName: 'Kojo', role: 'adult_learner', confirmAdult: true });
      return { token: r.body.accessToken as string, id: r.body.user.id as string };
    };
    it('needs the password, waits for an admin, honours the waiting time, then erases', async () => {
      const k = await adult();
      expect((await call('POST', '/account/deletion-request', k.token, { password: 'wrong-password-1' })).status).toBe(401);
      const req = await call('POST', '/account/deletion-request', k.token, { password: PASSWORD, reason: 'Moving to another app' });
      expect(req.status).toBe(201);
      expect(req.body.status).toBe('pending');
      expect((await call('POST', '/account/deletion-request', k.token, { password: PASSWORD })).status).toBe(409); // one at a time
      const q = (await call('GET', '/admin/deletion-requests', admin)).body;
      expect(q).toHaveLength(1);
      expect(q[0].person.name).toBe('Kojo');
      const id = q[0].id;
      expect((await call('POST', `/admin/deletion-requests/${id}/approve`, admin, { graceDays: 7 })).body).toMatchObject({ status: 'approved' });
      expect((await call('POST', `/admin/deletion-requests/${id}/approve`, admin, { graceDays: 7 })).status).toBe(409); // decided already
      expect(await t.app.get(DeletionService).processDue()).toBe(0); // still inside the waiting time
      expect((await t.db.query('select status from users where id = $1', [k.id])).rows[0].status).toBe('active');
      await t.db.query(`update deletion_requests set scheduled_for = now() - interval '1 minute'`);
      expect(await t.app.get(DeletionService).processDue()).toBe(1);
      const u = (await t.db.query('select email, phone, status, display_name from users where id = $1', [k.id])).rows[0];
      expect(u).toMatchObject({ email: null, phone: null, status: 'disabled', display_name: 'Deleted account' });
      const done = (await call('GET', '/admin/deletion-requests?status=completed', admin)).body;
      expect(done[0]).toMatchObject({ status: 'completed', reason: null });
      expect((await t.db.query(`select action from audit_log where action like 'deletion.%' order by id`)).rows.map((r) => r.action)).toEqual(['deletion.requested', 'deletion.approved', 'deletion.completed']);
    });
    it('can be cancelled, rejected with a reason, and never touches parents with children or admins', async () => {
      const k = await adult();
      await call('POST', '/account/deletion-request', k.token, { password: PASSWORD });
      expect((await call('DELETE', '/account/deletion-request', k.token)).body.status).toBe('cancelled');
      expect((await call('DELETE', '/account/deletion-request', k.token)).status).toBe(404);
      await call('POST', '/account/deletion-request', k.token, { password: PASSWORD });
      const id = (await call('GET', '/admin/deletion-requests', admin)).body[0].id;
      expect((await call('POST', `/admin/deletion-requests/${id}/reject`, admin, {})).status).toBe(400); // a reason is required
      expect((await call('POST', `/admin/deletion-requests/${id}/reject`, admin, { note: 'We need to keep an invoice record first' })).body.status).toBe('rejected');
      const { parent, student, child } = await studentFixture(t.baseUrl);
      expect((await call('POST', '/account/deletion-request', parent.accessToken, { password: PASSWORD })).status).toBe(409); // remove the child first
      expect((await call('POST', '/account/deletion-request', student.accessToken, { password: child.password })).status).toBe(403); // a parent decides for a child
      expect((await call('POST', '/account/deletion-request', admin, { password: PASSWORD })).status).toBe(403);
      await t.db.query(`update deletion_requests set status = 'cancelled'`);
    });
  });

  describe('school approval and seat limits', () => {
    const setup = async () => {
      const email = 'head@school.test';
      const r = await call('POST', '/auth/register', undefined, { email, ...contactFor(email), password: PASSWORD, displayName: 'Head', role: 'school_admin' });
      const token = r.body.accessToken as string;
      const school = (await call('POST', '/schools', token, { name: 'Sunrise Academy' })).body;
      const te = 'teacher@school.test';
      const teacher = (await call('POST', '/auth/register', undefined, { email: te, ...contactFor(te), password: PASSWORD, displayName: 'Mr Mensah', role: 'teacher' })).body.accessToken as string;
      await call('POST', `/schools/${school.id}/teachers`, token, { email: te });
      const cls = (await call('POST', '/classes', teacher, { schoolId: school.id, name: 'Basic 6' })).body;
      return { token: teacher, school, cls };
    };
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ displayName: `Pupil ${i + 1}`, ageBand: '7-12' }));

    it('keeps a new school waiting until approved, then enforces the seats and the pause', async () => {
      const { token, school, cls } = await setup();
      expect(school.status).toBe('pending');
      const blocked = await call('POST', `/classes/${cls.id}/students/bulk`, token, { students: rows(2), schoolHoldsParentConsent: true });
      expect(blocked.status).toBe(403);
      expect(blocked.body.message).toContain('waiting for approval');
      const listed = (await call('GET', '/admin/schools?status=pending', admin)).body;
      expect(listed[0]).toMatchObject({ name: 'Sunrise Academy', status: 'pending', seatsUsed: 0 });

      expect((await call('POST', `/admin/schools/${school.id}/approve`, admin, { seatLimit: 3 })).body).toMatchObject({ status: 'approved', seatLimit: 3 });
      expect((await call('POST', `/classes/${cls.id}/students/bulk`, token, { students: rows(2), schoolHoldsParentConsent: true })).status).toBe(201);
      const over = await call('POST', `/classes/${cls.id}/students/bulk`, token, { students: rows(2), schoolHoldsParentConsent: true });
      expect(over.status).toBe(409);
      expect(over.body.message).toContain('1 free seats of 3');
      expect((await call('GET', '/admin/schools', admin)).body[0].seatsUsed).toBe(2);
      expect((await call('PUT', `/admin/schools/${school.id}/seats`, admin, { seatLimit: 10 })).body.seatLimit).toBe(10);
      expect((await call('POST', `/classes/${cls.id}/students/bulk`, token, { students: rows(2), schoolHoldsParentConsent: true })).status).toBe(201);

      expect((await call('POST', `/admin/schools/${school.id}/suspend`, admin, { reason: 'Unpaid invoice' })).body.status).toBe('suspended');
      expect((await call('POST', `/classes/${cls.id}/students/bulk`, token, { students: rows(1), schoolHoldsParentConsent: true })).status).toBe(403);
      expect((await call('POST', `/admin/schools/${school.id}/suspend`, admin, { reason: 'x' })).status).toBe(400);
      expect((await t.db.query(`select action from audit_log where action like 'school.%' and action in ('school.approved','school.suspended','school.seats_set') order by id`)).rows.map((r) => r.action)).toEqual(['school.approved', 'school.seats_set', 'school.suspended']);
    });
    it('counts a parent joining by class code against the seats', async () => {
      const { school, cls } = await setup();
      await call('POST', `/admin/schools/${school.id}/approve`, admin, { seatLimit: 1 });
      const code = (await t.db.query('select join_code from classes where id = $1', [cls.id])).rows[0].join_code;
      const a = await studentFixture(t.baseUrl, 'p1@example.com', 'kid_one');
      const b = await studentFixture(t.baseUrl, 'p2@example.com', 'kid_two');
      const join = (f: any) => call('POST', `/children/${f.child.id}/classes`, f.parent.accessToken, { code });
      expect((await join(a)).status).toBeLessThan(300);
      expect((await join(a)).status).toBeLessThan(300); // the same child again takes no extra seat
      expect((await join(b)).status).toBe(409);
    });
  });

  describe('lesson rollback', () => {
    const publish = async (title: string) => {
      const d = (await call('POST', '/studio/drafts', admin, { content: { ...base, title, id: 'my-lesson', order: 500 } })).body;
      await call('POST', `/studio/drafts/${d.id}/submit`, admin);
      expect((await call('POST', `/studio/drafts/${d.id}/approve`, admin)).status).toBe(200);
    };
    it('keeps every published version and puts an earlier one back, audited and reversible', async () => {
      const { student } = await studentFixture(t.baseUrl);
      await publish('Links, first version');
      await publish('Links, bad edit');
      const title = async () => (await call('GET', '/content/lessons/my-lesson', student.accessToken)).body.lesson?.title ?? (await call('GET', '/content/lessons/my-lesson', student.accessToken)).body.title;
      expect(await title()).toBe('Links, bad edit');
      expect((await call('GET', '/studio/lessons', admin)).body[0]).toMatchObject({ id: 'my-lesson', versions: 2 });
      const v = (await call('GET', '/studio/lessons/my-lesson/versions', admin)).body;
      expect(v.map((x: any) => x.title)).toEqual(['Links, bad edit', 'Links, first version']);
      expect(v[0].isCurrent).toBe(true);
      expect((await call('POST', '/studio/lessons/my-lesson/rollback', admin, { versionId: v[0].id, reason: 'same' })).status).toBe(409); // already live
      expect((await call('POST', '/studio/lessons/my-lesson/rollback', admin, { versionId: v[1].id })).status).toBe(400); // a reason is required
      expect((await call('POST', '/studio/lessons/other/rollback', admin, { versionId: v[1].id, reason: 'wrong lesson' })).status).toBe(404);
      const after = await call('POST', '/studio/lessons/my-lesson/rollback', admin, { versionId: v[1].id, reason: 'The edit broke step 3' });
      expect(after.status).toBe(200);
      expect(await title()).toBe('Links, first version');
      expect(after.body).toHaveLength(3);
      expect(after.body[0].note).toContain('Rolled back to version');
      // the bad edit is still on record, so the rollback itself can be undone
      expect((await call('POST', '/studio/lessons/my-lesson/rollback', admin, { versionId: v[0].id, reason: 'Actually it was fine' })).status).toBe(200);
      expect(await title()).toBe('Links, bad edit');
      expect((await t.db.query(`select count(*)::int n from audit_log where action = 'studio.rollback'`)).rows[0].n).toBe(2);
      expect((await call('POST', '/studio/lessons/my-lesson/rollback', (await studentFixture(t.baseUrl, 'x@example.com', 'kid_x')).parent.accessToken, { versionId: v[1].id, reason: 'nope' })).status).toBe(403);
    });
  });
});
