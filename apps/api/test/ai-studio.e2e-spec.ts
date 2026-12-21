import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture } from './helpers';
import { ModulesService } from '../src/modules/modules.service';

describe('AI Studio', () => {
  let t: TestApp;
  let ai: Server;
  let down = false;
  let seen: any[] = [];
  let student: string;
  let studentId: string;

  beforeAll(async () => {
    ai = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        seen.push({ headers: req.headers, body: JSON.parse(raw || '{}') });
        if (down) { res.statusCode = 500; res.end(); return; }
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ text: 'Akwaaba! A joke for you.', source: 'primary', degraded: false, safety: false }));
      });
    });
    await new Promise<void>((r) => ai.listen(0, '127.0.0.1', r));
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${(ai.address() as AddressInfo).port}`;
    process.env.AI_SERVICE_KEY = 'k';
    t = await createTestApp();
  });
  afterAll(async () => { await t.close(); await new Promise((r) => ai.close(r)); delete process.env.AI_SERVICE_URL; delete process.env.AI_SERVICE_KEY; });
  beforeEach(async () => {
    down = false; seen = [];
    await resetDb(t.db);
    await t.app.get(ModulesService).reload();
    const f = await studentFixture(t.baseUrl);
    student = f.student.accessToken;
    studentId = f.student.user?.id ?? '';
  });
  const chat = (body: object, tk = student) => http(t.baseUrl, 'POST', '/ai-studio/chat', { token: tk, body });

  it('sends the persona and message to the playground agent without the student id', async () => {
    const r = await chat({ persona: 'You are a funny market trader.', message: 'Tell me a joke' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ text: 'Akwaaba! A joke for you.', degraded: false });
    expect(seen[0].body).toMatchObject({ agent: 'playground', persona: 'You are a funny market trader.', question: 'Tell me a joke' });
    expect(seen[0].body.student_ref).toMatch(/^[0-9a-f]{32}$/);
    if (studentId) expect(JSON.stringify(seen[0].body)).not.toContain(studentId);
  });

  it('says honestly that the helper is resting when the AI is down', async () => {
    down = true;
    const r = await chat({ persona: 'x', message: 'hi' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ degraded: true });
    expect(r.body.text).toContain('resting');
  });

  it('limits sizes, needs a message, and is for students only', async () => {
    expect((await chat({ persona: 'a'.repeat(601), message: 'hi' })).status).toBe(400);
    expect((await chat({ persona: '', message: '' })).status).toBe(400);
    const parent = (await registerParent(t.baseUrl, 'ptest@example.com')).accessToken;
    expect((await chat({ message: 'hi' }, parent)).status).toBe(403);
  });

  it('answers 404 when an admin switches the branch off', async () => {
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    const admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
    await http(t.baseUrl, 'PUT', '/studio/modules/ai-studio', { token: admin, body: { enabled: false } });
    expect((await chat({ message: 'hi' })).status).toBe(404);
  });
});
