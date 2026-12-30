import { createHash } from 'crypto';
import { OutboxService } from '../src/connect/outbox.service';
import { PASSWORD, TestApp, contactFor, createChild, createTestApp, http, loginStudent, registerParent, resetDb } from './helpers';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const reg = (t: TestApp, o: Record<string, unknown>) => http(t.baseUrl, 'POST', '/auth/register', { body: { email: 'ama@example.com', username: 'ama.m', phone: '0241234567', password: PASSWORD, displayName: 'Ama Mensah', role: 'parent', ...o } });

describe('username and phone contacts, sign-in alerts', () => {
  let t: TestApp; let outbox: OutboxService; let sent: { to: string; body: string }[];
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    outbox = t.app.get(OutboxService);
    sent = [];
    (outbox as any).cfg = { ...(outbox as any).cfg, connect: { ...(outbox as any).cfg.connect, mail: { provider: 'resend', apiKey: 'k', from: 'x' }, sms: { provider: 'arkesel', apiKey: 'k', username: '', sender: 'desloop' }, webUrl: 'https://desloop.test' } };
    outbox.fetcher = (async (url: string, init: any) => { const b = JSON.parse(init.body); sent.push({ to: String(b.to?.[0] ?? b.recipients?.[0]), body: String(b.text ?? b.message) }); return new Response(JSON.stringify({ status: 'success' }), { status: 200 }); }) as any;
  });
  const login = (identifier: string) => http(t.baseUrl, 'POST', '/auth/login', { body: { identifier, password: PASSWORD } });

  it('needs a username and a phone to register, and keeps both in one clean form', async () => {
    expect((await reg(t, { username: undefined })).status).toBe(400);
    expect((await reg(t, { phone: undefined })).status).toBe(400);
    expect((await reg(t, { phone: '12345' })).status).toBe(400);
    expect((await reg(t, { username: 'ab' })).status).toBe(400);
    expect((await reg(t, { username: '12345678' })).status).toBe(400); // must not look like a phone number
    expect((await reg(t, { username: 'Admin' })).status).toBe(400); // reserved
    expect((await reg(t, { username: 'has space' })).status).toBe(400);
    expect((await reg(t, {})).status).toBe(201);
    const u = (await t.db.query('select username, phone, phone_verified_at from users')).rows[0];
    expect(u).toMatchObject({ username: 'ama.m', phone: '+233241234567', phone_verified_at: null });
    const dup = await reg(t, { email: 'other@example.com', phone: '0200000001' });
    expect(dup.status).toBe(409); expect(dup.body.message).toMatch(/username is taken/);
  });

  it('texts a confirmation code, and only a confirmed phone can sign you in', async () => {
    const r = await reg(t, {}); const token = r.body.accessToken;
    await outbox.drain();
    const code = sent.find((s) => s.to === '+233241234567')!.body.match(/code is (\d{6})/)![1];
    expect((await login('0241234567')).status).toBe(401); // not confirmed yet
    expect((await http(t.baseUrl, 'POST', '/account/contact/phone/verify', { token, body: { code: '000000' === code ? '111111' : '000000' } })).status).toBe(400);
    const ok = await http(t.baseUrl, 'POST', '/account/contact/phone/verify', { token, body: { code } });
    expect(ok.status).toBe(200); expect(ok.body.phoneVerified).toBe(true);
    for (const id of ['0241234567', '+233 24 123 4567', 'ama.m', 'AMA@example.com']) expect((await login(id)).status).toBe(200);
  });

  it('locks a code after five wrong tries and does not let two accounts confirm the same number', async () => {
    const a = await reg(t, {});
    for (let i = 0; i < 5; i++) await http(t.baseUrl, 'POST', '/account/contact/phone/verify', { token: a.body.accessToken, body: { code: '123456' } });
    expect((await http(t.baseUrl, 'POST', '/account/contact/phone/verify', { token: a.body.accessToken, body: { code: '123456' } })).status).toBe(429);
    await t.db.query('update users set phone_verified_at = now()');
    const b = await reg(t, { email: 'b@example.com', username: 'bee.b' }); // same number, not confirmed
    await t.db.query(`insert into phone_codes (user_id, phone, code_hash, expires_at) values ($1, '+233241234567', $2, now() + interval '5 minutes') on conflict (user_id) do update set code_hash = $2`, [b.body.user.id, sha(`${b.body.user.id}:222222`)]);
    expect((await http(t.baseUrl, 'POST', '/account/contact/phone/verify', { token: b.body.accessToken, body: { code: '222222' } })).status).toBe(409);
  });

  it('sends a sign-in alert by email and text, once per half hour, and respects the settings', async () => {
    const r = await reg(t, {}); const token = r.body.accessToken;
    await t.db.query('update users set phone_verified_at = now()');
    await outbox.drain(); sent.length = 0;
    expect((await login('ama.m')).status).toBe(200);
    await outbox.drain();
    expect(sent.map((s) => s.to).sort()).toEqual(['+233241234567', 'ama@example.com']);
    expect(sent.find((s) => s.to === 'ama@example.com')!.body).toContain('https://desloop.test/account');
    sent.length = 0; await login('ama.m'); await outbox.drain();
    expect(sent).toHaveLength(0); // same half hour
    const off = await http(t.baseUrl, 'PUT', '/account/contact', { token, body: { signinSms: false } });
    expect(off.body.signinSms).toBe(false);
    await t.db.query(`update outbox set dedupe_key = 'old' where dedupe_key like 'signin:%'`);
    await login('ama.m'); await outbox.drain();
    expect(sent.map((s) => s.to)).toEqual(['ama@example.com']);
  });

  it('never alerts or texts a child; the parent decides marketing, off until asked', async () => {
    const p = await registerParent(t.baseUrl, 'kid-parent@example.com');
    const kid = await createChild(t.baseUrl, p.accessToken, 'kofi_k', 'sunshine1');
    await outbox.drain(); sent.length = 0;
    const c = await loginStudent(t.baseUrl, 'kofi_k', 'sunshine1'); await outbox.drain();
    expect(sent).toHaveLength(0);
    const me = await http(t.baseUrl, 'GET', '/account/contact', { token: p.accessToken });
    expect(me.body).toMatchObject({ marketingEmail: false, signinEmail: true, signinSms: true, phoneVerified: false });
    const on = await http(t.baseUrl, 'PUT', '/account/contact', { token: p.accessToken, body: { marketingEmail: true } });
    expect(on.body.marketingEmail).toBe(true);
    expect((await http(t.baseUrl, 'PUT', '/account/contact', { token: c.accessToken, body: { marketingEmail: true } })).status).toBe(400);
  });

  it('lets a person change their username and phone; a new phone has to be confirmed again', async () => {
    const r = await reg(t, {}); const token = r.body.accessToken;
    await t.db.query('update users set phone_verified_at = now()');
    expect((await http(t.baseUrl, 'PUT', '/account/contact', { token, body: { username: 'ama.new' } })).body.username).toBe('ama.new');
    const other = await registerParent(t.baseUrl, 'taken@example.com');
    expect((await http(t.baseUrl, 'PUT', '/account/contact', { token: other.accessToken, body: { username: 'ama.new' } })).status).toBe(409);
    const changed = await http(t.baseUrl, 'PUT', '/account/contact', { token, body: { phone: '+233 55 000 1111' } });
    expect(changed.body).toMatchObject({ phone: '+233550001111', phoneVerified: false });
    expect((await login('+233550001111')).status).toBe(401);
    expect(contactFor('x@y.z').phone).toMatch(/^\+23320\d{7}$/);
  });
});
