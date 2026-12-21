import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { TestApp, createTestApp, http, resetDb, studentFixture } from './helpers';

describe('mentor', () => {
  let t: TestApp;
  let ai: Server;
  let seen: { headers: any; body: any }[] = [];
  let mode: 'ok' | 'down' | 'error' = 'ok';

  beforeAll(async () => {
    ai = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        seen.push({ headers: req.headers, body: JSON.parse(raw || '{}') });
        if (mode === 'error') { res.statusCode = 500; res.end('boom'); return; }
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ text: 'Look at your closing tag.', source: 'primary', degraded: false, safety: false }));
      });
    });
    await new Promise<void>((r) => ai.listen(0, '127.0.0.1', r));
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${(ai.address() as AddressInfo).port}`;
    process.env.AI_SERVICE_KEY = 'svc-key';
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
    await new Promise((r) => ai.close(r));
    delete process.env.AI_SERVICE_URL;
    delete process.env.AI_SERVICE_KEY;
  });

  let token: string;
  let studentId: string;
  let parentToken: string;
  beforeEach(async () => {
    seen = [];
    mode = 'ok';
    await resetDb(t.db);
    const f = await studentFixture(t.baseUrl);
    token = f.student.accessToken;
    studentId = f.student.user.id;
    parentToken = f.parent.accessToken;
  });

  const ask = (body: object, tk = token) => http(t.baseUrl, 'POST', '/mentor/ask', { token: tk, body });

  it('answers through the AI service with the service key and a pseudonymous ref', async () => {
    const r = await ask({ question: 'why is my page blank?', topic: 'html', lessonId: 'html-intro' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ text: 'Look at your closing tag.', source: 'primary', degraded: false });
    expect(seen).toHaveLength(1);
    expect(seen[0].headers['x-service-key']).toBe('svc-key');
    expect(seen[0].body.lesson_title).toBe('HTML: your first page');
    expect(seen[0].body.student_ref).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(seen[0].body)).not.toContain(studentId);
  });

  it('uses the same ref for the same learner and a different one for another', async () => {
    await ask({ question: 'a' });
    await ask({ question: 'b' });
    const other = await studentFixture(t.baseUrl, 'p2@example.com', 'ben_k');
    await ask({ question: 'c' }, other.student.accessToken);
    expect(seen[0].body.student_ref).toBe(seen[1].body.student_ref);
    expect(seen[2].body.student_ref).not.toBe(seen[0].body.student_ref);
  });

  it('passes code to the coach', async () => {
    await ask({ question: 'what is wrong?', agent: 'coach', code: 'print(x' , topic: 'python' });
    expect(seen[0].body).toMatchObject({ agent: 'coach', code: 'print(x', topic: 'python' });
  });

  it('explains with the student age band, the step title and the authored facts', async () => {
    const r = await ask({ agent: 'explain', lessonId: 'html-intro', stepIndex: 0, topic: 'html' });
    expect(r.status).toBe(200);
    expect(seen).toHaveLength(1);
    const b = seen[0].body;
    expect(b.agent).toBe('explain');
    expect(b.question.length).toBeGreaterThan(5);
    expect(typeof b.concept).toBe('string');
    expect(b.facts).toContain('You could build');
    expect(JSON.stringify(b)).not.toContain(studentId);
  });

  it('falls back to the lesson text for the explainer when the AI service fails', async () => {
    mode = 'error';
    const r = await ask({ agent: 'explain', lessonId: 'html-intro', stepIndex: 0 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ source: 'lesson', degraded: true });
    expect(r.body.text).toContain('What it is:');
    expect(r.body.text).toContain('You could build:');
  });

  it('allows an empty question only for the explainer', async () => {
    expect((await ask({ agent: 'explain', lessonId: 'html-intro' })).status).toBe(200);
    expect((await ask({ agent: 'mentor', question: '' })).status).toBe(400);
    expect((await ask({ agent: 'coach', question: '   ' })).status).toBe(400);
  });

  it('still answers with a built-in hint when the AI service fails', async () => {
    mode = 'error';
    const r = await ask({ question: 'help', topic: 'css' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ source: 'hint', degraded: true });
    expect(r.body.text.length).toBeGreaterThan(10);
  });

  it('records that a question was asked, but not its content', async () => {
    await ask({ question: 'my secret question text' });
    const rows = await t.db.query(`select actor_id, meta from audit_log where action = 'mentor.ask'`);
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].actor_id).toBe(studentId);
    expect(JSON.stringify(rows.rows[0])).not.toContain('secret question');
  });

  it('is for students only and needs sign-in', async () => {
    expect((await ask({ question: 'hi' }, parentToken)).status).toBe(403);
    expect((await http(t.baseUrl, 'POST', '/mentor/ask', { body: { question: 'hi' } })).status).toBe(401);
  });

  it('rejects empty, oversized and unknown-topic requests', async () => {
    expect((await ask({ question: '   ' })).status).toBe(400);
    expect((await ask({ question: 'x'.repeat(601) })).status).toBe(400);
    expect((await ask({ question: 'hi', topic: 'cobol' })).status).toBe(400);
    expect((await ask({ question: 'hi', code: 'x'.repeat(6001) })).status).toBe(400);
  });
});
