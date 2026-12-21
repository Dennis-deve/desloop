import { lessonSchema } from '../src/content/content.types';
import { LESSONS } from '../src/content/lessons';
import { TestApp, createTestApp, http, resetDb, studentFixture } from './helpers';

describe('content', () => {
  let t: TestApp;
  let token: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.db); token = (await studentFixture(t.baseUrl)).student.accessToken; });

  it('requires sign-in', async () => {
    expect((await http(t.baseUrl, 'GET', '/content/catalog')).status).toBe(401);
  });

  it('lists every lesson in order with step counts', async () => {
    const r = await http(t.baseUrl, 'GET', '/content/catalog', { token });
    expect(r.status).toBe(200);
    expect(r.body.lessons.map((l: any) => l.id)).toEqual(['html-intro', 'css-colors', 'js-first']);
    expect(r.body.lessons[0].stepCount).toBe(LESSONS[0].steps.length);
  });

  it('serves a lesson and answers 304 when the saved copy is current', async () => {
    const first = await fetch(`${t.baseUrl}/content/lessons/html-intro`, { headers: { authorization: `Bearer ${token}` } });
    expect(first.status).toBe(200);
    const etag = first.headers.get('etag')!;
    expect(etag).toBeTruthy();
    const again = await fetch(`${t.baseUrl}/content/lessons/html-intro`, { headers: { authorization: `Bearer ${token}`, 'if-none-match': etag } });
    expect(again.status).toBe(304);
  });

  it('returns 404 for an unknown lesson', async () => {
    expect((await http(t.baseUrl, 'GET', '/content/lessons/nope', { token })).status).toBe(404);
  });

  it('keeps every shipped lesson valid and quiz answers in range', () => {
    for (const l of LESSONS) expect(() => lessonSchema.parse(l)).not.toThrow();
  });

  it('requires a real-life block and a why on every read/try step', () => {
    for (const l of LESSONS) {
      const { realLife, ...noReal } = l as any;
      expect(() => lessonSchema.parse(noReal)).toThrow();
      const steps = l.steps.map((st: any) => (st.type === 'quiz' ? st : { ...st, why: undefined }));
      if (l.steps.some((st: any) => st.type !== 'quiz')) expect(() => lessonSchema.parse({ ...l, steps })).toThrow();
    }
  });

  it('keeps lesson ids matching the web app progress ids', () => {
    expect(LESSONS.map((l) => l.id)).toEqual(['html-intro', 'css-colors', 'js-first']);
  });
});
