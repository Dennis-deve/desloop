import { APP_CONFIG, AppConfig } from '../src/config';
import { KnowledgeSyncService, lessonText } from '../src/mentor/knowledge-sync.service';
import { ContentService } from '../src/content/content.service';
import { TestApp, createTestApp } from './helpers';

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
});
