import { AssistantsService } from '../src/assistants/assistants.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb } from './helpers';

describe('staff assistants', () => {
  let t: TestApp; let admin: string; let adminId: string; let svc: AssistantsService; let sent: any[];
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  beforeAll(async () => { t = await createTestApp(); svc = t.app.get(AssistantsService); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com'); adminId = a.user.id;
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [adminId]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
    for (const k of ['social', 'marketplace', 'talent']) await call('PUT', `/studio/modules/${k}`, admin, { enabled: true });
    (svc as any).cfg.aiServiceUrl = 'http://ai.test'; sent = [];
    svc.fetcher = (async (u: any, init: any) => {
      sent.push({ u, body: JSON.parse(init.body) });
      if (String(u).endsWith('/talent')) return new Response(JSON.stringify({ ranking: [{ n: 1, reason: 'knows HTML' }, { n: 9, reason: 'bad' }], source: 'x' }), { status: 200 });
      return new Response(JSON.stringify({ text: 'Suggestion: reject', source: 'x' }), { status: 200 });
    }) as any;
  });
  afterAll(() => { (svc as any).cfg.aiServiceUrl = ''; });

  it('community: staff get a suggestion, nothing is decided', async () => {
    const p = await t.db.query(`insert into social_posts (community, band, author_id, body) values ('c','adult',$1,'call me 0244') returning id`, [adminId]);
    const r = await call('POST', `/assist/community/${p.rows[0].id}`, admin);
    expect(r.status).toBe(200); expect(r.body.text).toContain('reject');
    expect(sent[0].body.material).toContain('call me 0244');
    expect((await t.db.query('select status from social_posts where id = $1', [p.rows[0].id])).rows[0].status).toBe('pending');
    const plain = await registerParent(t.baseUrl, 'plain@example.com');
    expect((await call('POST', `/assist/community/${p.rows[0].id}`, plain.accessToken)).status).toBe(403);
  });

  it('listing review and seller help', async () => {
    const l = await t.db.query(`insert into market_listings (seller_id,title,description,licence,price_minor,files) values ($1,'Maths pack','A pack of worksheets for class','cc-by',500,'{"a.txt":"x"}') returning id`, [adminId]);
    expect((await call('POST', `/assist/listing-review/${l.rows[0].id}`, admin)).status).toBe(200);
    expect(sent[0].body.material).toContain('a.txt');
    expect((await call('POST', '/assist/listing-help', admin, { title: 'Maths pack', description: 'Worksheets for primary maths' })).status).toBe(200);
    expect((await call('POST', '/assist/listing-help', admin, { title: 'x', description: 'y' })).status).toBe(400);
  });

  it('video script is admin only', async () => {
    const body = { title: 'What is HTML', ageBand: '7-12', text: 'HTML is the language that gives web pages their structure.' };
    expect((await call('POST', '/assist/video', admin, body)).body.note).toContain('into a video');
    // the narrator route is admin only, and answers 503 when no voice server is set
    expect((await call('POST', '/assist/video/speak', admin, { text: 'Hello class' })).status).toBe(503);
    expect((await call('POST', '/assist/video/speak', (await registerParent(t.baseUrl, 'plain2@example.com')).accessToken, { text: 'Hello' })).status).toBe(403);
    const plain = await registerParent(t.baseUrl, 'plain@example.com');
    expect((await call('POST', '/assist/video', plain.accessToken, body)).status).toBe(403);
  });

  it('talent: verified recruiters only; AI sees no names; unknown numbers dropped', async () => {
    const rec = await registerParent(t.baseUrl, 'rec@example.com');
    expect((await call('POST', '/assist/talent', rec.accessToken, { role: 'Junior web developer needed' })).status).toBe(403);
    await t.db.query(`insert into recruiters (user_id, company, purpose, status) values ($1,'Acme','hiring juniors for web','verified')`, [rec.user.id]);
    const dev = await registerParent(t.baseUrl, 'dev@example.com');
    await t.db.query(`update users set age_band = 'adult' where id = $1`, [dev.user.id]);
    await t.db.query(`insert into talent_profiles (user_id, headline, skills, visible) values ($1,'Web learner','HTML, CSS',true)`, [dev.user.id]);
    const r = await call('POST', '/assist/talent', rec.accessToken, { role: 'Junior web developer needed' });
    expect(r.status).toBe(200);
    expect(r.body.matches).toEqual([{ talentId: dev.user.id, headline: 'Web learner', reason: 'knows HTML' }]);
    expect(JSON.stringify(sent)).not.toMatch(/dev@example|\.com/);
  });

  it('no AI service configured: clear 503', async () => {
    (svc as any).cfg.aiServiceUrl = '';
    expect((await call('POST', '/assist/video', admin, { title: 'What is HTML', ageBand: '7-12', text: 'HTML is the language that gives web pages structure.' })).status).toBe(503);
  });
});
