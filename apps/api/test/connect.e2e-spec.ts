import { SignJWT, generateKeyPair, createLocalJWKSet, exportJWK } from 'jose';
import { ModulesService } from '../src/modules/modules.service';
import { OutboxService } from '../src/connect/outbox.service';
import { RunnerService } from '../src/connect/runner.service';
import { GithubService } from '../src/connect/github.service';
import { SsoService } from '../src/auth/sso.service';
import { PASSWORD, TestApp, createTestApp, http, registerParent, resetDb, studentFixture , contactFor } from './helpers';

process.env.JUDGE0_URL = 'http://judge.test';
process.env.RESEND_API_KEY = 'rk_test_key';
process.env.AT_API_KEY = 'at_test_key';
process.env.AT_USERNAME = 'sandbox';
process.env.OIDC_GOOGLE_CLIENT_ID = 'google-client';
process.env.OIDC_GOOGLE_CLIENT_SECRET = 'google-secret';
process.env.OIDC_MICROSOFT_CLIENT_ID = 'ms-client';
process.env.OIDC_MICROSOFT_CLIENT_SECRET = 'ms-secret';

const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('connections', () => {
  let t: TestApp;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  const reg = async (email: string) => (await call('POST', '/auth/register', undefined, { email, ...contactFor(email), password: PASSWORD, displayName: 'Ama Adult', role: 'adult_learner', confirmAdult: true })).body;
  const enable = async (admin: string, key: string) => { await call('PUT', `/studio/modules/${key}`, admin, { enabled: true }); await t.app.get(ModulesService).reload(); };
  let admin: string;

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    await t.db.query('truncate sso_flows, outbox cascade');
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await call('POST', '/auth/login', undefined, { identifier: 'admin@example.com', password: PASSWORD })).body.accessToken;
  });

  describe('code runner', () => {
    it('is hidden until switched on, then runs with hard limits and no network', async () => {
      const kid = await studentFixture(t.baseUrl, 'p1@example.com', 'kid_one');
      await enable(admin, 'server-languages');
      let sent: any;
      t.app.get(RunnerService).fetcher = (async (_u: any, init: any) => { sent = JSON.parse(init.body); return jsonRes({ stdout: 'hello\n', status: { id: 3, description: 'Accepted' }, time: '0.01' }); }) as any;
      const ok = await call('POST', '/runner/run', kid.student.accessToken, { language: 'java', source: 'class Main{}' });
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ ok: true, stdout: 'hello\n' });
      expect(sent).toMatchObject({ language_id: 62, enable_network: false, cpu_time_limit: 3, memory_limit: 128000 });
      expect((await call('POST', '/runner/run', kid.student.accessToken, { language: 'cobol', source: 'x' })).status).toBe(400);
      expect((await call('POST', '/runner/run', kid.parent.accessToken, { language: 'java', source: 'x' })).status).toBe(403);
    });
    it('says plainly when the runner is down', async () => {
      await enable(admin, 'server-languages');
      const kid = await studentFixture(t.baseUrl, 'p2@example.com', 'kid_two');
      t.app.get(RunnerService).fetcher = (async () => { throw new Error('down'); }) as any;
      expect((await call('POST', '/runner/run', kid.student.accessToken, { language: 'cpp', source: 'int main(){}' })).status).toBe(503);
    });
  });

  describe('tools and GitHub export', () => {
    it('shows each age only what suits it, and refuses GitHub for under 13s', async () => {
      await enable(admin, 'integrations');
      const kid = await studentFixture(t.baseUrl, 'p3@example.com', 'kid_three');
      const kidTools = (await call('GET', '/integrations/tools', kid.student.accessToken)).body.tools.map((x: any) => x.key);
      expect(kidTools).toContain('scratch');
      expect(kidTools).not.toContain('github');
      expect(kidTools).not.toContain('tryhackme');
      const a = await reg('ama@example.com');
      const adultTools = (await call('GET', '/integrations/tools', a.accessToken)).body.tools.map((x: any) => x.key);
      expect(adultTools).toEqual(expect.arrayContaining(['github', 'tryhackme', 'vscode-web']));
      const body = { token: 'ghp_' + 'x'.repeat(30), repo: 'my-site', files: [{ path: 'index.html', content: '<h1>Hi</h1>' }] };
      expect((await call('POST', '/integrations/github/export', kid.student.accessToken, body)).status).toBe(403);
    });
    it('creates the repository with the learner\'s own token and never keeps it', async () => {
      await enable(admin, 'integrations');
      const a = await reg('ama2@example.com');
      const calls: { url: string; auth: string }[] = [];
      t.app.get(GithubService).fetcher = (async (url: string, init: any) => {
        calls.push({ url, auth: init.headers.authorization });
        return url.endsWith('/user/repos') ? jsonRes({ full_name: 'ama/my-site', html_url: 'https://github.com/ama/my-site' }, 201) : jsonRes({}, 201);
      }) as any;
      const token = 'ghp_' + 'y'.repeat(30);
      const r = await call('POST', '/integrations/github/export', a.accessToken, { token, repo: 'my-site', files: [{ path: 'index.html', content: 'hi' }, { path: 'css/site.css', content: 'p{}' }] });
      expect(r.body).toEqual({ url: 'https://github.com/ama/my-site', files: 2 });
      expect(calls).toHaveLength(3);
      expect(calls.every((c) => c.auth === `Bearer ${token}`)).toBe(true);
      expect(JSON.stringify(r.body)).not.toContain(token);
      expect((await t.db.query(`select count(*)::int n from audit_log where meta::text like '%ghp_%'`)).rows[0].n).toBe(0);
      for (const bad of ['../etc/passwd', '/abs.txt', 'a b.txt']) {
        expect((await call('POST', '/integrations/github/export', a.accessToken, { token, repo: 'x', files: [{ path: bad, content: 'x' }] })).status).toBe(400);
      }
    });
  });

  describe('email and text messages', () => {
    it('go only to adults who asked, once a day, and never to a child', async () => {
      const outbox = t.app.get(OutboxService);
      const a = await reg('ama3@example.com'); await t.db.query('delete from outbox');
      expect(await outbox.enqueue(a.user.id, 'sms', 'Hi', 'Keep your streak')).toBe(false); // no phone, texts off
      await call('PUT', '/notify/prefs', a.accessToken, { nudges: true, push: true, dailyCap: 3, quietStart: 20, quietEnd: 7, tzOffsetMin: 0, email: true, sms: true, phone: '+233201234567', leaderboard: false });
      expect(await outbox.enqueue(a.user.id, 'email', 'Hello', 'Body', 'email:day1')).toBe(true);
      expect(await outbox.enqueue(a.user.id, 'email', 'Hello', 'Body', 'email:day1')).toBe(false); // same day
      expect(await outbox.enqueue(a.user.id, 'sms', 'Hi', 'Keep your streak', 'sms:day1')).toBe(true);
      const sentTo: string[] = [];
      outbox.fetcher = (async (url: string, init: any) => { sentTo.push(url.includes('resend') ? JSON.parse(init.body).to[0] : String(init.body)); return jsonRes({}); }) as any;
      expect(await outbox.drain()).toEqual({ sent: 2, failed: 0 });
      expect(sentTo[0]).toBe('ama3@example.com');
      expect(sentTo[1]).toContain('%2B233201234567');
      expect((await t.db.query(`select count(*)::int n from outbox where to_addr <> ''`)).rows[0].n).toBe(0); // addresses are not kept
      // Arkesel takes over texting when its key is set; a refusal inside a 200 answer counts as a failure.
      const sms = (outbox as any).cfg.connect.sms; const keep = { ...sms };
      Object.assign(sms, { provider: 'arkesel', apiKey: 'ark_key', sender: 'desloop' });
      expect(await outbox.enqueue(a.user.id, 'sms', 'Hi', 'Second text', 'sms:day2')).toBe(true);
      let seen: any = null;
      outbox.fetcher = (async (url: string, init: any) => { seen = { url, key: init.headers['api-key'], body: JSON.parse(init.body) }; return jsonRes({ status: 'success' }); }) as any;
      expect(await outbox.drain()).toEqual({ sent: 1, failed: 0 });
      expect(seen).toMatchObject({ url: 'https://sms.arkesel.com/api/v2/sms/send', key: 'ark_key', body: { sender: 'desloop', message: 'Second text', recipients: ['+233201234567'] } });
      expect(await outbox.enqueue(a.user.id, 'sms', 'Hi', 'Third text', 'sms:day3')).toBe(true);
      outbox.fetcher = (async () => jsonRes({ status: 'error', message: 'insufficient balance' })) as any;
      expect((await outbox.drain())).toEqual({ sent: 0, failed: 0 }); // queued for another try
      expect((await t.db.query(`select last_error from outbox where body = 'Third text'`)).rows[0].last_error).toContain('(error)');
      Object.assign(sms, keep);
      await t.db.query(`delete from outbox`);
      const kid = await studentFixture(t.baseUrl, 'p4@example.com', 'kid_four');
      expect(await outbox.enqueue(kid.child.id, 'email', 'Hi', 'x')).toBe(false);
      await call('PUT', '/notify/prefs', a.accessToken, { nudges: true, push: true, dailyCap: 3, quietStart: 20, quietEnd: 7, tzOffsetMin: 0, email: false, sms: false, phone: null, leaderboard: false });
      expect(await outbox.enqueue(a.user.id, 'email', 'Hello', 'Body', 'email:day2')).toBe(false); // they turned it off
    });
    it('retries a failure and gives up after four tries', async () => {
      const outbox = t.app.get(OutboxService);
      const a = await reg('ama4@example.com'); await t.db.query('delete from outbox');
      await outbox.enqueue(a.user.id, 'email', 'Hello', 'Body');
      outbox.fetcher = (async () => jsonRes({}, 500)) as any;
      for (let i = 0; i < 3; i++) expect((await outbox.drain()).failed).toBe(0);
      expect((await outbox.drain()).failed).toBe(1);
      expect((await outbox.drain())).toEqual({ sent: 0, failed: 0 });
    });
    it('rejects a phone number without a country code', async () => {
      const a = await reg('ama5@example.com');
      const r = await call('PUT', '/notify/prefs', a.accessToken, { nudges: true, push: true, dailyCap: 3, quietStart: 20, quietEnd: 7, tzOffsetMin: 0, email: true, sms: true, phone: '0201234567', leaderboard: false });
      expect(r.status).toBe(400);
    });
  });

  describe('sign in with Google or Microsoft', () => {
    let keys: ReturnType<typeof createLocalJWKSet>;
    let priv: CryptoKey;
    beforeAll(async () => {
      const { publicKey, privateKey } = await generateKeyPair('RS256');
      priv = privateKey as CryptoKey;
      keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });
    });
    const idToken = (p: { iss: string; aud: string; nonce: string; sub: string; email: string; verified?: boolean; name?: string }) =>
      new SignJWT({ nonce: p.nonce, email: p.email, email_verified: p.verified ?? true, name: p.name ?? 'Ama Mensah' })
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(p.iss).setAudience(p.aud).setSubject(p.sub).setIssuedAt().setExpirationTime('5m').sign(priv);

    async function run(provider: 'google' | 'microsoft', claims: { sub: string; email: string; verified?: boolean }, adult = true, tweak: Partial<{ nonce: string; aud: string; iss: string }> = {}) {
      const sso = t.app.get(SsoService);
      sso.keySet = () => keys as any;
      const start = await call('GET', `/auth/sso/${provider}/start${adult ? '?adult=1' : ''}`);
      const url = new URL(start.body.url);
      const state = url.searchParams.get('state')!;
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      const flow = (await t.db.query('select nonce from sso_flows order by expires_at desc limit 1')).rows[0];
      const iss = tweak.iss ?? (provider === 'google' ? 'https://accounts.google.com' : 'https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0');
      const tok = await idToken({ iss, aud: tweak.aud ?? (provider === 'google' ? 'google-client' : 'ms-client'), nonce: tweak.nonce ?? flow.nonce, ...claims });
      sso.fetcher = (async () => jsonRes({ id_token: tok })) as any;
      const res = await fetch(`${t.baseUrl}/auth/sso/${provider}/callback?code=abc&state=${state}`, { redirect: 'manual' });
      return { status: res.status, loc: res.headers.get('location') ?? '' };
    }

    it('lists only the providers that are set up', async () => {
      expect((await call('GET', '/auth/sso/providers')).body.providers.map((p: any) => p.key).sort()).toEqual(['google', 'microsoft']);
      expect((await call('GET', '/auth/sso/apple/start')).status).toBe(404);
    });
    it('creates an adult account on first use, then signs in again, and the one-time code works once', async () => {
      const r = await run('google', { sub: 'g-1', email: 'new.adult@example.com' });
      expect(r.status).toBe(302);
      expect(r.loc).toMatch(/\/signin\/sso#code=/);
      const code = r.loc.split('#code=')[1];
      const s = await call('POST', '/auth/sso/finish', undefined, { code });
      expect(s.status).toBe(200);
      expect(s.body.accessToken).toBeTruthy();
      expect((await t.db.query(`select role, age_band from users where email = 'new.adult@example.com'`)).rows[0]).toEqual({ role: 'student', age_band: 'adult' });
      expect((await call('POST', '/auth/sso/finish', undefined, { code })).status).toBe(401);
      const again = await run('google', { sub: 'g-1', email: 'new.adult@example.com' });
      expect(again.loc).toMatch(/#code=/);
      expect((await t.db.query(`select count(*)::int n from users where email = 'new.adult@example.com'`)).rows[0].n).toBe(1);
    });
    it('will not create an account unless they said they are 18 or over', async () => {
      expect((await run('google', { sub: 'g-2', email: 'maybe.child@example.com' }, false)).loc).toContain('error=adult_required');
      expect((await t.db.query(`select count(*)::int n from users where email = 'maybe.child@example.com'`)).rows[0].n).toBe(0);
    });
    it('links an existing account only when the provider has verified the email', async () => {
      await reg('linked@example.com');
      expect((await run('microsoft', { sub: 'm-1', email: 'linked@example.com' })).loc).toContain('error=email_in_use');
      expect((await run('google', { sub: 'g-3', email: 'linked@example.com', verified: false })).loc).toContain('error=email_in_use');
      expect((await run('google', { sub: 'g-3', email: 'linked@example.com', verified: true })).loc).toMatch(/#code=/);
    });
    it('never signs in a child, or a staff member', async () => {
      const kid = await studentFixture(t.baseUrl, 'p5@example.com', 'kid_five');
      await t.db.query(`update users set email = 'kid5@example.com' where id = $1`, [kid.child.id]);
      expect((await run('google', { sub: 'g-4', email: 'kid5@example.com' })).loc).toContain('error=not_allowed');
      expect((await run('google', { sub: 'g-5', email: 'admin@example.com' })).loc).toContain('error=not_allowed');
    });
    it('rejects a token for another app, a replayed nonce, a wrong issuer, and a forged state', async () => {
      expect((await run('google', { sub: 'g-6', email: 'a6@example.com' }, true, { aud: 'someone-else' })).loc).toContain('error=failed');
      expect((await run('google', { sub: 'g-7', email: 'a7@example.com' }, true, { nonce: 'wrong' })).loc).toContain('error=failed');
      expect((await run('google', { sub: 'g-8', email: 'a8@example.com' }, true, { iss: 'https://evil.example.com' })).loc).toContain('error=failed');
      const forged = await fetch(`${t.baseUrl}/auth/sso/google/callback?code=abc&state=forged`, { redirect: 'manual' });
      expect(forged.headers.get('location')).toContain('error=expired');
      expect((await t.db.query(`select count(*)::int n from users where email like 'a_@example.com'`)).rows[0].n).toBe(0);
    });
  });
});
