import { APP_CONFIG, AppConfig } from '../src/config';
import { KnowledgeSyncService, lessonText } from '../src/mentor/knowledge-sync.service';
import { ContentService } from '../src/content/content.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb } from './helpers';

describe('lesson knowledge for the AI mentor', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });

  it('turns a lesson into searchable text that includes why it matters', () => {
    const l = t.app.get(ContentService).all()[0];
    const text = lessonText(l);
    expect(text).toContain(l.realLife.whatItIs);
    expect(text.length).toBeGreaterThan(100);
  });

  it('sends approved lessons once, again only after a change, and nothing about learners', async () => {
    const cfg = t.app.get<AppConfig>(APP_CONFIG);
    const svc = t.app.get(KnowledgeSyncService);
    const sent: any[] = [];
    svc.fetcher = (async (_u: any, init: any) => { sent.push({ url: _u, body: JSON.parse(init.body), key: init.headers['x-service-key'] }); return new Response('{}'); }) as any;
    cfg.aiServiceUrl = ''; expect(await svc.sync()).toBe(false);
    cfg.aiServiceUrl = 'http://ai.test'; cfg.aiServiceKey = 'k';
    expect(await svc.sync()).toBe(true);
    expect(await svc.sync()).toBe(false); // nothing changed
    expect(sent[0].url).toBe('http://ai.test/knowledge/sync');
    expect(sent[0].key).toBe('k');
    expect(sent[0].body.docs.length).toBe(t.app.get(ContentService).all().length);
    expect(Object.keys(sent[0].body.docs[0]).sort()).toEqual(['id', 'text', 'title']);
    svc.fetcher = (async () => new Response('no', { status: 500 })) as any;
    (svc as any).lastHash = '';
    await expect(svc.sync()).rejects.toThrow(/500/);
    cfg.aiServiceUrl = ''; cfg.aiServiceKey = '';
  });

  it('lets only an admin manage approved answers, and sends active ones to the mentor', async () => {
    await resetDb(t.db);
    await t.db.query('truncate approved_answers');
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    const admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
    const p = await registerParent(t.baseUrl, 'p@example.com');
    expect((await http(t.baseUrl, 'GET', '/mentor/approved', { token: p.accessToken })).status).toBe(403);
    expect((await http(t.baseUrl, 'POST', '/mentor/approved', { token: admin, body: { question: 'ab', answer: 'x' } })).status).toBe(400);
    const made = await http(t.baseUrl, 'POST', '/mentor/approved', { token: admin, body: { question: 'What is a browser?', answer: 'A browser is the app that opens websites, like Chrome.' } });
    expect(made.status).toBe(201);
    const svc = t.app.get(KnowledgeSyncService);
    const cfg = t.app.get<AppConfig>(APP_CONFIG);
    let body: any; cfg.aiServiceUrl = 'http://ai.test';
    svc.fetcher = (async (_u: any, init: any) => { body = JSON.parse(init.body); return new Response('{}'); }) as any;
    (svc as any).lastHash = ''; await svc.sync();
    expect(body.docs.some((d: any) => d.title.startsWith('Approved answer: What is a browser?'))).toBe(true);
    await http(t.baseUrl, 'PUT', `/mentor/approved/${made.body.id}`, { token: admin, body: { question: 'What is a browser?', answer: 'A browser is the app that opens websites, like Chrome.', active: false } });
    (svc as any).lastHash = ''; await svc.sync();
    expect(body.docs.some((d: any) => d.id.startsWith('qa-'))).toBe(false);
    cfg.aiServiceUrl = '';
  });
});
