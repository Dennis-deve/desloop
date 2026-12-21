import { BadRequestException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../common/password';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { AuthService } from './auth.service';

export type SsoProvider = 'google' | 'microsoft' | 'apple';
const PROVIDERS: Record<SsoProvider, { label: string; auth: string; token: string; jwks: string; issuer: RegExp; scope: string; extra?: Record<string, string> }> = {
  google: { label: 'Google', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', jwks: 'https://www.googleapis.com/oauth2/v3/certs', issuer: /^https:\/\/accounts\.google\.com$/, scope: 'openid email profile' },
  microsoft: { label: 'Microsoft', auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', jwks: 'https://login.microsoftonline.com/common/discovery/v2.0/keys', issuer: /^https:\/\/login\.microsoftonline\.com\/[0-9a-f-]+\/v2\.0$/, scope: 'openid email profile' },
  apple: { label: 'Apple', auth: 'https://appleid.apple.com/auth/authorize', token: 'https://appleid.apple.com/auth/token', jwks: 'https://appleid.apple.com/auth/keys', issuer: /^https:\/\/appleid\.apple\.com$/, scope: 'name email', extra: { response_mode: 'form_post' } },
};
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const b64u = (b: Buffer) => b.toString('base64url');
const FLOW_MINUTES = 10;

/**
 * Sign in with Google, Microsoft or Apple (OpenID Connect, authorization code with PKCE, state and nonce).
 * Adults and parents only. Children never sign in this way, and staff accounts keep their password and code.
 * The web app gets a one-time code, never a token in a web address.
 */
@Injectable()
export class SsoService {
  fetcher: typeof fetch = (...a) => fetch(...a);
  private readonly keys = new Map<SsoProvider, JWTVerifyGetKey>();
  /** Replaceable in tests. */
  keySet(p: SsoProvider): JWTVerifyGetKey {
    let k = this.keys.get(p);
    if (!k) { k = createRemoteJWKSet(new URL(PROVIDERS[p].jwks)); this.keys.set(p, k); }
    return k;
  }

  constructor(
    private readonly db: DatabaseService, private readonly auth: AuthService, private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  providers() { return (Object.keys(PROVIDERS) as SsoProvider[]).filter((p) => this.cfg.connect.sso[p]).map((p) => ({ key: p, label: PROVIDERS[p].label })); }
  private redirectUri(p: SsoProvider) { return `${this.cfg.connect.publicApiUrl}/auth/sso/${p}/callback`; }
  private conf(p: string): SsoProvider {
    if (!(p in PROVIDERS) || !this.cfg.connect.sso[p as SsoProvider]) throw new NotFoundException('That sign-in is not switched on');
    return p as SsoProvider;
  }

  async start(providerName: string, adultOk: boolean) {
    const p = this.conf(providerName);
    const state = b64u(randomBytes(24)), nonce = b64u(randomBytes(16)), verifier = b64u(randomBytes(32));
    await this.db.query(
      `insert into sso_flows (state_hash, provider, nonce, verifier, adult_ok, expires_at) values ($1,$2,$3,$4,$5, now() + ($6 || ' minutes')::interval)`,
      [sha(state), p, nonce, verifier, adultOk, String(FLOW_MINUTES)]);
    const q = new URLSearchParams({
      response_type: 'code', client_id: this.cfg.connect.sso[p]!.clientId, redirect_uri: this.redirectUri(p), scope: PROVIDERS[p].scope,
      state, nonce, code_challenge: b64u(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', ...(PROVIDERS[p].extra ?? {}),
    });
    return { url: `${PROVIDERS[p].auth}?${q}` };
  }

  /** Finishes the provider's redirect. Returns where to send the browser; every failure gets the same plain answer. */
  async callback(providerName: string, code: string | undefined, state: string | undefined, ip?: string): Promise<string> {
    const fail = (why: string) => `${this.cfg.connect.webUrl}/signin/sso#error=${encodeURIComponent(why)}`;
    try {
      const p = this.conf(providerName);
      if (!code || !state) return fail('cancelled');
      const flow = (await this.db.query(
        `update sso_flows set used_at = now() where state_hash = $1 and used_at is null and expires_at > now() and provider = $2 returning *`, [sha(state), p])).rows[0];
      if (!flow) return fail('expired');
      const idToken = await this.exchange(p, code, flow.verifier);
      const claims = await this.verify(p, idToken, flow.nonce);
      const userId = await this.resolveUser(p, claims, flow.adult_ok);
      const one = b64u(randomBytes(32));
      await this.db.query(`update sso_flows set handoff_hash = $1, user_id = $2, expires_at = now() + interval '60 seconds', used_at = null where id = $3`, [sha(one), userId, flow.id]);
      await this.audit.log({ actorId: userId, action: 'auth.sso_ok', ip, meta: { provider: p } });
      return `${this.cfg.connect.webUrl}/signin/sso#code=${one}`;
    } catch (e) {
      await this.audit.log({ action: 'auth.sso_failed', ip, meta: { provider: providerName, reason: (e as Error).message.slice(0, 80) } }).catch(() => undefined);
      const m = (e as Error).message;
      return fail(m === 'adult_required' || m === 'not_allowed' || m === 'email_in_use' ? m : 'failed');
    }
  }

  async finish(oneTime: string, ip?: string) {
    const f = (await this.db.query(
      `update sso_flows set used_at = now() where handoff_hash = $1 and used_at is null and expires_at > now() returning user_id`, [sha(oneTime)])).rows[0];
    if (!f) throw new UnauthorizedException('That sign-in link has expired. Please try again.');
    return this.auth.startSession(f.user_id, ip, 'sso');
  }

  private async exchange(p: SsoProvider, code: string, verifier: string): Promise<string> {
    const c = this.cfg.connect.sso[p]!;
    const r = await this.fetcher(PROVIDERS[p].token, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri(p), client_id: c.clientId, client_secret: c.clientSecret, code_verifier: verifier }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error('token_exchange');
    const j = (await r.json()) as { id_token?: string };
    if (!j.id_token) throw new Error('no_id_token');
    return j.id_token;
  }

  async verify(p: SsoProvider, idToken: string, nonce: string) {
    const { payload } = await jwtVerify(idToken, this.keySet(p), { audience: this.cfg.connect.sso[p]!.clientId, algorithms: ['RS256', 'ES256'] });
    if (!PROVIDERS[p].issuer.test(String(payload.iss))) throw new Error('bad_issuer');
    if (payload.nonce !== nonce) throw new Error('bad_nonce');
    if (!payload.sub) throw new Error('no_subject');
    return {
      sub: String(payload.sub),
      email: typeof payload.email === 'string' ? payload.email.toLowerCase() : null,
      // Google and Apple say whether they checked the email. Microsoft does not, so it is never trusted to link an existing account.
      emailVerified: p !== 'microsoft' && (payload.email_verified === true || payload.email_verified === 'true'),
      name: typeof payload.name === 'string' ? payload.name : null,
    };
  }

  private async resolveUser(p: SsoProvider, c: { sub: string; email: string | null; emailVerified: boolean; name: string | null }, adultOk: boolean): Promise<string> {
    const linked = (await this.db.query(`select u.id, u.role, u.age_band, u.status from sso_identities i join users u on u.id = i.user_id where i.provider = $1 and i.subject = $2`, [p, c.sub])).rows[0];
    if (linked) {
      if (linked.status !== 'active' || !(linked.role === 'parent' || (linked.role === 'student' && linked.age_band === 'adult'))) throw new Error('not_allowed');
      return linked.id;
    }
    if (!c.email) throw new Error('no_email');
    const existing = (await this.db.query('select id, role, age_band, status from users where email = $1', [c.email])).rows[0];
    if (existing) {
      const ok = existing.status === 'active' && (existing.role === 'parent' || (existing.role === 'student' && existing.age_band === 'adult'));
      if (!ok) throw new Error('not_allowed');
      if (!c.emailVerified) throw new Error('email_in_use');
      await this.db.query('insert into sso_identities (provider, subject, user_id) values ($1,$2,$3) on conflict do nothing', [p, c.sub, existing.id]);
      return existing.id;
    }
    // A new account is an adult learner, and only if they said they are 18 or over before leaving for the provider.
    if (!adultOk) throw new Error('adult_required');
    const hash = await hashPassword(b64u(randomBytes(32))); // nobody knows this password; they can set one later with "forgot password"
    const display = (c.name ?? c.email.split('@')[0]).slice(0, 60);
    return this.db.tx(async (cl) => {
      const u = (await cl.query(`insert into users (role, email, username, password_hash, display_name, age_band) values ('student', $1, $1, $2, $3, 'adult') returning id`, [c.email, hash, display])).rows[0];
      await cl.query('insert into sso_identities (provider, subject, user_id) values ($1,$2,$3)', [p, c.sub, u.id]);
      return u.id as string;
    });
  }
}
