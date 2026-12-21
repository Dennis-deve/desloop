import { ModulesService } from '../src/modules/modules.service';
import { PASSWORD, TestApp, createTestApp, http, loginStudent, registerParent, resetDb } from './helpers';

describe('staff roles and safeguarding', () => {
  let t: TestApp;
  let admin: string;
  const call = (m: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
    await call('PUT', '/studio/modules/social', admin, { enabled: true });
    await t.app.get(ModulesService).reload();
  });

  async function adult(email: string) {
    const r = await registerParent(t.baseUrl, email);
    return { token: r.accessToken, id: r.user.id };
  }
  async function appoint(email: string, role: 'moderator' | 'safeguarding_lead') {
    const r = await call('POST', '/staff/roster', admin, { email, role });
    expect(r.status).toBe(200);
  }
  async function teen(username = 'ama_t') {
    const parent = await registerParent(t.baseUrl, `p_${username}@example.com`);
    const c = await call('POST', '/children', parent.accessToken, { displayName: 'Ama Boateng', username, password: 'kidpass1', ageBand: '13-17' });
    await call('PUT', `/social/children/${c.body.id}`, parent.accessToken, { enabled: true });
    const s = await loginStudent(t.baseUrl, username, 'kidpass1');
    return { token: s.accessToken, id: s.user.id, parent };
  }

  it('only the platform admin can appoint, and a removed person loses access at once', async () => {
    const m = await adult('mod@example.com');
    expect((await call('POST', '/staff/roster', m.token, { email: 'mod@example.com', role: 'moderator' })).status).toBe(403);
    expect((await call('POST', '/staff/roster', admin, { email: 'nobody@example.com', role: 'moderator' })).status).toBe(404);
    await appoint('mod@example.com', 'moderator');
    expect((await call('GET', '/staff/me', m.token)).body).toMatchObject({ roles: ['moderator'], active: true });
    const roster = (await call('GET', '/staff/roster', admin)).body.staff;
    expect(roster).toHaveLength(1);
    expect((await call('DELETE', `/staff/roster/${m.id}/moderator`, admin)).status).toBe(200);
    expect((await call('GET', '/staff/cases', m.token)).status).toBe(403);
  });

  it('a signed-in person with no role cannot see any case or use the moderation queue', async () => {
    const x = await adult('x@example.com');
    expect((await call('GET', '/staff/cases', x.token)).status).toBe(403);
    expect((await call('GET', '/social/moderation', x.token)).status).toBe(403);
  });

  it('a wellbeing message opens a case without keeping the words, and a moderator cannot read a critical case', async () => {
    await appoint((await adult('mod@example.com')) && 'mod@example.com', 'moderator');
    const mod = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'mod@example.com', password: PASSWORD } })).body.accessToken;
    const k = await teen();
    const r = await call('POST', '/social/communities/teens-code/posts', k.token, { text: 'i want to die' });
    expect(r.status).toBe(422);
    expect((await call('GET', '/social/communities/teens-code/posts', k.token)).body.posts).toHaveLength(0);

    const all = (await t.db.query('select * from safeguarding_cases')).rows;
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ source: 'distress', band: '13-17', risk: 'critical', status: 'open' });
    expect(JSON.stringify(all)).not.toMatch(/want to die/i); // nothing the child typed is kept

    // A second attempt the same day adds to the same case.
    await call('POST', '/social/communities/teens-code/posts', k.token, { text: 'i want to die' });
    expect((await t.db.query('select report_count from safeguarding_cases')).rows[0].report_count).toBe(2);

    expect((await call('GET', '/staff/cases', mod)).body.cases).toHaveLength(0); // critical belongs to the lead
    expect((await call('GET', `/staff/cases/${all[0].id}`, mod)).status).toBe(403);
    expect((await call('POST', `/staff/cases/${all[0].id}/decide`, mod, { outcome: 'close', decision: 'Looks fine to me, closing it.' })).status).toBe(403);

    const lead = (await call('GET', `/staff/cases/${all[0].id}`, admin)).body;
    expect(lead.canDecide).toBe(true);
    expect(lead.advice.note).toMatch(/person decides/i);
    expect(lead.subject.parents[0].email).toBe('p_ama_t@example.com'); // the lead can reach the family
    expect((await t.db.query(`select 1 from audit_log where action = 'safeguarding.subject_viewed'`)).rowCount).toBe(1);
  });

  it('a person decides: the lead closes and can suspend, and a closed case cannot be reopened by notes', async () => {
    const k = await teen();
    await call('POST', '/social/communities/teens-code/posts', k.token, { text: 'i want to die' });
    const id = (await t.db.query('select id from safeguarding_cases')).rows[0].id;
    expect((await call('POST', `/staff/cases/${id}/decide`, admin, { outcome: 'close', decision: 'short' })).status).toBe(400);
    const d = await call('POST', `/staff/cases/${id}/decide`, admin, { outcome: 'close_and_suspend', decision: 'Family contacted by phone; account paused for a week.' });
    expect(d.status).toBe(200);
    expect((await call('POST', '/auth/login', undefined, { identifier: 'ama_t', password: 'kidpass1' })).status).toBe(401);
    expect((await call('POST', `/staff/cases/${id}/note`, admin, { body: 'one more thing' })).status).toBe(409);
    expect((await t.db.query(`select 1 from audit_log where action = 'safeguarding.decided'`)).rowCount).toBe(1);
  });

  it('a moderator can open a case, add notes and escalate it to the lead', async () => {
    const m = await adult('mod@example.com');
    await appoint('mod@example.com', 'moderator');
    const opened = await call('POST', '/staff/cases', m.token, { summary: 'A parent emailed us about a post they found upsetting.', band: 'adult' });
    expect(opened.status).toBe(201);
    expect((await call('POST', `/staff/cases/${opened.body.id}/note`, m.token, { body: 'Checked the thread. Nothing more.' })).status).toBe(200);
    expect((await call('POST', `/staff/cases/${opened.body.id}/escalate`, m.token, { body: 'Please look, the parent is distressed.' })).status).toBe(200);
    const row = (await t.db.query('select status, risk from safeguarding_cases where id = $1', [opened.body.id])).rows[0];
    expect(row).toMatchObject({ status: 'escalated', risk: 'high' });
    expect((await call('GET', `/staff/cases/${opened.body.id}`, m.token)).status).toBe(200); // escalated cases stay visible
    expect((await call('POST', `/staff/cases/${opened.body.id}/decide`, m.token, { outcome: 'close', decision: 'I would like to close this one.' })).status).toBe(403);
  });

  it('a reported post opens a report case, and moderators can still review the post queue', async () => {
    const m = await adult('mod@example.com');
    await appoint('mod@example.com', 'moderator');
    const a = await teen('teen_a');
    const b = await teen('teen_b');
    const posted = await call('POST', '/social/communities/teens-code/posts', a.token, { text: 'Anyone building a weather app?' });
    await call('POST', `/social/moderation/${posted.body.id}/approve`, m.token); // a moderator approves it
    expect((await call('POST', `/social/posts/${posted.body.id}/report`, b.token, { reason: 'rude to me' })).status).toBe(200);
    const cases = (await call('GET', '/staff/cases', m.token)).body.cases;
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ source: 'report', band: '13-17', reportCount: 1 });
    expect(['medium', 'high', 'critical']).toContain(cases[0].risk); // anything touching a child is at least medium
  });

  it('the adviser can only raise a risk, never lower it', async () => {
    const a = await teen('teen_c');
    await call('POST', '/social/communities/teens-code/posts', a.token, { text: 'i want to die' });
    const id = (await t.db.query('select id from safeguarding_cases')).rows[0].id;
    await call('POST', `/staff/cases/${id}/reassess`, admin);
    expect((await t.db.query('select risk from safeguarding_cases where id = $1', [id])).rows[0].risk).toBe('critical');
  });
});
