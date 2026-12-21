import { totp } from '../src/common/crypto';
import { LESSONS } from '../src/content/lessons';
import { PASSWORD, TestApp, createTestApp, http, loginStudent, registerParent, resetDb, studentFixture, uuid } from './helpers';

describe('account security, payout details, certificates and notifications', () => {
  let t: TestApp;
  let admin: string;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  const login = (identifier: string, password = PASSWORD) => http(t.baseUrl, 'POST', '/auth/login', { body: { identifier, password } });

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await login('admin@example.com')).body.accessToken;
  });

  describe('two-step sign-in', () => {
    it('asks for a code after the password, accepts a good one, and each recovery code works once', async () => {
      const p = await registerParent(t.baseUrl, 'mfa@example.com');
      const setup = await call('POST', '/account/mfa/setup', p.accessToken);
      expect(setup.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
      expect((await call('POST', '/account/mfa/enable', p.accessToken, { code: '000000' })).status).toBe(400);
      const enabled = await call('POST', '/account/mfa/enable', p.accessToken, { code: totp(setup.body.secret) });
      expect(enabled.body.recoveryCodes).toHaveLength(8);
      expect((await t.db.query('select secret_enc from user_mfa')).rows[0].secret_enc).not.toContain(setup.body.secret); // stored encrypted

      const first = await login('mfa@example.com');
      expect(first.body).toMatchObject({ mfaRequired: true });
      expect(first.body.accessToken).toBeUndefined(); // no session yet
      expect((await call('GET', '/auth/me', first.body.mfaToken)).status).toBe(401); // the challenge is not a session
      expect((await call('POST', '/auth/mfa', undefined, { mfaToken: first.body.mfaToken, code: '123456' })).status).toBe(401);
      const ok = await call('POST', '/auth/mfa', undefined, { mfaToken: first.body.mfaToken, code: totp(setup.body.secret) });
      expect(ok.status).toBe(200);
      expect(ok.body.accessToken).toBeTruthy();

      const rc = enabled.body.recoveryCodes[0];
      const c2 = (await login('mfa@example.com')).body.mfaToken;
      expect((await call('POST', '/auth/mfa', undefined, { mfaToken: c2, code: rc })).status).toBe(200);
      const c3 = (await login('mfa@example.com')).body.mfaToken;
      expect((await call('POST', '/auth/mfa', undefined, { mfaToken: c3, code: rc })).status).toBe(401); // used up

      expect((await call('POST', '/account/mfa/disable', p.accessToken, { password: 'wrong-password-123', code: totp(setup.body.secret) })).status).toBe(401);
      expect((await call('POST', '/account/mfa/disable', p.accessToken, { password: PASSWORD, code: totp(setup.body.secret) })).status).toBe(200);
      expect((await login('mfa@example.com')).body.accessToken).toBeTruthy();
    });

    it('is for adults: a child account cannot turn it on', async () => {
      const f = await studentFixture(t.baseUrl);
      expect((await call('POST', '/account/mfa/setup', f.student.accessToken)).status).toBe(403);
    });
  });

  describe('payout and tax details', () => {
    const details = { legalName: 'Kofi Mensah', country: 'GH', residency: 'resident', taxId: 'C0012345678', method: 'mobile_money', provider: 'MTN MoMo', account: '0244123456' };

    it('keeps numbers encrypted, shows only the last four, and lets staff reveal them only on the record', async () => {
      const p = await registerParent(t.baseUrl, 'earner@example.com');
      expect((await call('GET', '/account/payee', p.accessToken)).body.complete).toBe(false);
      expect((await call('PUT', '/account/payee', p.accessToken, { ...details, taxId: undefined })).status).toBe(400); // tax ID or a reason
      const saved = await call('PUT', '/account/payee', p.accessToken, details);
      expect(saved.body).toMatchObject({ complete: true, taxIdLast4: '5678', accountLast4: '3456', method: 'mobile_money' });
      expect(JSON.stringify(saved.body)).not.toMatch(/C0012345678|0244123456/);
      const raw = JSON.stringify((await t.db.query('select * from payee_profiles')).rows);
      expect(raw).not.toMatch(/C0012345678|0244123456/); // not stored as plain text

      expect((await call('GET', `/account/payee/${p.user.id}/reveal`, p.accessToken)).status).toBe(403);
      const shown = await call('GET', `/account/payee/${p.user.id}/reveal`, admin);
      expect(shown.body).toMatchObject({ taxId: 'C0012345678', account: '0244123456' });
      expect((await t.db.query(`select 1 from audit_log where action = 'payee.revealed'`)).rowCount).toBe(1);
    });

    it('accepts "no tax ID yet" with a reason, and Paystack-only sellers give tax details but no account number', async () => {
      const p = await registerParent(t.baseUrl, 'seller@example.com');
      const r = await call('PUT', '/account/payee', p.accessToken, { legalName: 'Efua Owusu', country: 'GH', residency: 'resident', noTaxIdReason: 'Below the registration threshold', method: 'paystack' });
      expect(r.body).toMatchObject({ complete: true, method: 'paystack', accountLast4: null });
    });

    it('is not available to children', async () => {
      const f = await studentFixture(t.baseUrl);
      expect((await call('PUT', '/account/payee', f.student.accessToken, details)).status).toBe(403);
    });
  });

  describe('your data', () => {
    it('exports what we hold, and deleting removes the person but not the money records', async () => {
      const f = await studentFixture(t.baseUrl);
      await t.db.query(`insert into lesson_progress (id, student_id, lesson_id, furthest_step, completed, client_updated_at) values ($1, $2, 'x', 1, true, now())`, [uuid(), f.student.user.id]);
      const exp = (await call('GET', '/account/export', f.parent.accessToken)).body;
      expect(exp.account.email).toBe('parent@example.com');
      expect(exp.children).toEqual([expect.objectContaining({ username: 'amina_k' })]);

      // A parent must remove children first.
      expect((await call('POST', '/account/delete', f.parent.accessToken, { password: PASSWORD, confirm: 'DELETE' })).status).toBe(409);
      expect((await call('POST', `/account/children/${f.child.id}/delete`, f.student.accessToken)).status).toBe(403); // a child cannot delete themselves
      expect((await call('POST', `/account/children/${f.child.id}/delete`, f.parent.accessToken)).status).toBe(200);
      expect((await login('amina_k', 'sunshine1')).status).toBe(401);
      const kid = (await t.db.query('select display_name, username, status from users where id = $1', [f.child.id])).rows[0];
      expect(kid).toMatchObject({ display_name: 'Deleted account', status: 'disabled' });
      expect(kid.username).toMatch(/^deleted-/);
      expect((await t.db.query('select count(*)::int as n from lesson_progress where student_id = $1 and not deleted', [f.child.id])).rows[0].n).toBe(0);
      expect((await t.db.query('select 1 from parent_students where student_id = $1', [f.child.id])).rowCount).toBe(0);

      expect((await call('POST', '/account/delete', f.parent.accessToken, { password: 'wrong-password-123', confirm: 'DELETE' })).status).toBe(401);
      expect((await call('POST', '/account/delete', f.parent.accessToken, { password: PASSWORD, confirm: 'DELETE' })).status).toBe(200);
      expect((await login('parent@example.com')).status).toBe(401);
      expect((await registerParent(t.baseUrl, 'parent@example.com')).accessToken).toBeTruthy(); // the email is free again
      expect((await t.db.query(`select count(*)::int as n from audit_log where action in ('account.deleted', 'child.deleted')`)).rows[0].n).toBe(2);
    });

    it('an admin account cannot be deleted from the app', async () => {
      expect((await call('POST', '/account/delete', admin, { password: PASSWORD, confirm: 'DELETE' })).status).toBe(403);
    });
  });

  describe('certificates, parent alerts and the founder dashboard', () => {
    async function finishAll(studentId: string, only?: string) {
      for (const l of LESSONS.filter((x) => !only || x.track === only)) {
        await t.db.query(`insert into lesson_progress (id, student_id, lesson_id, furthest_step, completed, client_updated_at) values ($1, $2, $3, 3, true, now())`, [uuid(), studentId, l.id]);
      }
    }

    it('issues one certificate per finished track, verifiable by anyone, showing a first name only', async () => {
      const f = await studentFixture(t.baseUrl);
      expect((await call('GET', '/certificates', f.student.accessToken)).body.certificates).toHaveLength(0);
      const track = LESSONS[0].track;
      await finishAll(f.student.user.id, track);
      const mine = (await call('GET', '/certificates', f.student.accessToken)).body.certificates;
      expect(mine).toHaveLength(1);
      expect((await call('GET', '/certificates', f.student.accessToken)).body.certificates).toHaveLength(1); // not issued twice
      const v = await call('GET', `/verify/${mine[0].code.toLowerCase()}`);
      expect(v.status).toBe(200);
      expect(v.body).toMatchObject({ valid: true, holder: 'Amina', track });
      expect(JSON.stringify(v.body)).not.toMatch(/amina_k|parent@example/);
      expect((await call('GET', '/verify/ZZZZZZZZZZ')).status).toBe(404);
      expect((await call('GET', '/certificates', f.parent.accessToken)).status).toBe(403);
    });

    it('tells a parent about milestones and the week, once each, and a stranger sees nothing', async () => {
      const f = await studentFixture(t.baseUrl);
      await finishAll(f.student.user.id, LESSONS[0].track);
      const n1 = (await call('GET', '/notifications', f.parent.accessToken)).body;
      const kinds = n1.notifications.map((n: any) => n.kind);
      expect(kinds).toEqual(expect.arrayContaining(['milestone', 'certificate', 'weekly']));
      expect(n1.notifications.find((n: any) => n.kind === 'milestone').body).toMatch(/Amina completed/);
      const n2 = (await call('GET', '/notifications', f.parent.accessToken)).body;
      expect(n2.notifications).toHaveLength(n1.notifications.length); // nothing duplicated
      expect((await call('POST', `/notifications/${n1.notifications[0].id}/read`, f.parent.accessToken)).status).toBe(200);
      const other = await registerParent(t.baseUrl, 'other@example.com');
      expect((await call('GET', '/notifications', other.accessToken)).body.notifications).toHaveLength(0);
      expect((await call('POST', `/notifications/${n1.notifications[0].id}/read`, other.accessToken)).status).toBe(404);

      const w = (await call('GET', `/insights/weekly/${f.child.id}`, f.parent.accessToken)).body;
      expect(w).toMatchObject({ child: 'Amina' });
      expect(w.lessonsCompleted.length).toBeGreaterThan(0);
      expect((await call('GET', `/insights/weekly/${f.child.id}`, other.accessToken)).status).toBe(404);
    });

    it('gives the founder the headline numbers, and only the founder', async () => {
      const f = await studentFixture(t.baseUrl);
      await finishAll(f.student.user.id, LESSONS[0].track);
      expect((await call('GET', '/insights/founder', f.parent.accessToken)).status).toBe(403);
      const d = (await call('GET', '/insights/founder', admin)).body;
      expect(d.users).toMatchObject({ student: 1 });
      expect(d.learning.lessonsCompleted).toBeGreaterThan(0);
      expect(d.learning).toHaveProperty('completionRate');
      expect(d).toHaveProperty('openSafeguardingCases');
    });
  });
});
