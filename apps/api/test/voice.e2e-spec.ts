import { createServer, Server } from 'http';
import { APP_CONFIG, AppConfig } from '../src/config';
import { ModulesService } from '../src/modules/modules.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture } from './helpers';

describe('voice', () => {
  let t: TestApp; let fake: Server; let seen: { path: string; type?: string; len: number; key?: string }[] = [];
  beforeAll(async () => {
    t = await createTestApp();
    fake = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        seen.push({ path: req.url!, type: req.headers['content-type'], len: Buffer.concat(chunks).length, key: req.headers['x-service-key'] as string });
        if (req.url!.startsWith('/voice/status')) { res.setHeader('content-type', 'application/json'); return res.end('{"transcribe":true,"speak":true}'); }
        if (req.url!.startsWith('/voice/transcribe')) { res.setHeader('content-type', 'application/json'); return res.end('{"text":"hello there"}'); }
        res.setHeader('content-type', 'audio/wav'); res.end(Buffer.from('WAVDATA'));
      });
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  });
  afterAll(async () => { fake.close(); await t.close(); });
  beforeEach(async () => { await resetDb(t.db); seen = []; });
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });

  it('says voice is off when no AI service is set, then passes audio through when it is', async () => {
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    const admin = (await call('POST', '/auth/login', undefined, { identifier: 'admin@example.com', password: PASSWORD })).body.accessToken;
    await call('PUT', '/studio/modules/ai-mentor', admin, { enabled: true }); await t.app.get(ModulesService).reload();
    const kid = await studentFixture(t.baseUrl, 'p@example.com', 'kid_v');
    const cfg = t.app.get<AppConfig>(APP_CONFIG);
    cfg.aiServiceUrl = '';
    expect((await call('GET', '/voice/status', kid.student.accessToken)).body).toEqual({ transcribe: false, speak: false });
    expect((await call('POST', '/voice/speak', kid.student.accessToken, { text: 'hi' })).status).toBe(503);
    cfg.aiServiceUrl = `http://127.0.0.1:${(fake.address() as any).port}`; cfg.aiServiceKey = 'svc-key';
    expect((await call('GET', '/voice/status', kid.student.accessToken)).body).toEqual({ transcribe: true, speak: true });
    const up = await fetch(`${t.baseUrl}/voice/transcribe?language=fr`, { method: 'POST', headers: { authorization: `Bearer ${kid.student.accessToken}`, 'content-type': 'audio/webm' }, body: new Uint8Array(500) });
    expect(await up.json()).toEqual({ text: 'hello there' });
    expect(seen.find((s) => s.path.startsWith('/voice/transcribe'))).toMatchObject({ path: '/voice/transcribe?language=fr', len: 500, key: 'svc-key' });
    const sp = await fetch(`${t.baseUrl}/voice/speak`, { method: 'POST', headers: { authorization: `Bearer ${kid.student.accessToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hello', language: 'tw' }) });
    expect(sp.headers.get('content-type')).toContain('audio/wav');
    expect(Buffer.from(await sp.arrayBuffer()).toString()).toBe('WAVDATA');
    expect((await call('POST', '/voice/speak', kid.parent.accessToken, { text: 'hi' })).status).toBe(403);
    expect((await call('POST', '/voice/speak', kid.student.accessToken, { text: 'hi', language: 'xx' })).status).toBe(400);
    cfg.aiServiceUrl = ''; cfg.aiServiceKey = '';
  });
});
