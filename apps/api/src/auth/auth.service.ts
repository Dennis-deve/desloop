import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service';
import { hashPassword, verifyPassword } from '../common/password';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { OutboxService } from '../connect/outbox.service';
import { looksLikePhone, normalizePhone } from '../common/phone';
import { ContactService } from '../account/contact.service';
import { AccountService } from '../account/account.service';
import { AccessTokenPayload, MfaChallenge, Role, TokenResponse } from './auth.types';
import { LoginDto, RegisterDto } from './auth.schemas';

interface UserRow {
  id: string;
  role: Role;
  email: string | null;
  username: string | null;
  password_hash: string;
  display_name: string;
  age_band: string | null;
  status: 'active' | 'disabled';
  failed_logins: number;
  locked_until: Date | null;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// A real hash to compare against when the account does not exist, so that a missing account
// and a wrong password take about the same time.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword('not-a-real-password'));

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly account: AccountService,
    private readonly outbox: OutboxService,
    private readonly contact: ContactService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  async register(dto: RegisterDto, ip?: string): Promise<TokenResponse> {
    const passwordHash = await hashPassword(dto.password);
    return this.db.tx(async (c) => {
      let user: UserRow;
      try {
        // An adult learner is a student account that signs itself up: no parent, age band 'adult', email doubles as username.
        const adult = dto.role === 'adult_learner';
        const res = adult
          ? await c.query<UserRow>(
              `insert into users (role, email, username, phone, password_hash, display_name, age_band)
               values ('student', $1, $2, $3, $4, $5, 'adult') returning *`,
              [dto.email, dto.username, dto.phone, passwordHash, dto.displayName],
            )
          : await c.query<UserRow>(
              `insert into users (role, email, username, phone, password_hash, display_name)
               values ($1, $2, $3, $4, $5, $6) returning *`,
              [dto.role, dto.email, dto.username, dto.phone, passwordHash, dto.displayName],
            );
        user = res.rows[0];
      } catch (err) {
        if ((err as { code?: string }).code === '23505') {
          const what = String((err as { constraint?: string }).constraint ?? '');
          throw new ConflictException(what.includes('username') ? 'That username is taken. Please choose another.' : 'An account with this email already exists');
        }
        throw err;
      }
      if (dto.referralCode) {
        const { rows } = await c.query<{ user_id: string }>('select user_id from referral_codes where code = $1', [dto.referralCode]);
        if (rows[0] && rows[0].user_id !== user.id) await c.query('update users set referred_by = $1 where id = $2', [rows[0].user_id, user.id]);
      }
      await this.audit.log(
        { actorId: user.id, action: 'auth.register', entity: 'user', entityId: user.id, ip, meta: { role: dto.role } },
        c,
      );
      return this.issueTokens(user, randomUUID(), c);
    }).then(async (tokens) => { await this.contact.sendPhoneCode(tokens.user.id).catch(() => undefined); return tokens; });
  }

  async login(dto: LoginDto, ip?: string): Promise<TokenResponse | MfaChallenge> {
    // Sign in with a username, an email or a confirmed phone number.
    const byEmail = dto.identifier.includes('@');
    const phone = !byEmail && looksLikePhone(dto.identifier) ? normalizePhone(dto.identifier) : null;
    const { rows } = phone
      ? await this.db.query<UserRow>('select * from users where phone = $1 and phone_verified_at is not null', [phone])
      : await this.db.query<UserRow>(`select * from users where ${byEmail ? 'email' : 'username'} = $1`, [dto.identifier]);
    const user = rows[0];

    if (!user) {
      await verifyPassword(dto.password, await getDummyHash());
      await this.audit.log({
        action: 'auth.login_failed',
        ip,
        meta: { reason: 'unknown_account', identifierHash: sha256(dto.identifier).slice(0, 16) },
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.status !== 'active') {
      await this.audit.log({ actorId: user.id, action: 'auth.login_failed', ip, meta: { reason: 'disabled' } });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.locked_until && user.locked_until.getTime() > Date.now()) {
      await this.audit.log({ actorId: user.id, action: 'auth.login_blocked', ip, meta: { reason: 'locked' } });
      throw new HttpException('Too many failed attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const ok = await verifyPassword(dto.password, user.password_hash);
    if (!ok) {
      // An expired lock restarts the count at 1 instead of re-locking on the very next miss.
      const { rows: updated } = await this.db.query<{ failed_logins: number; locked_until: Date | null }>(
        `update users set
           failed_logins = case when locked_until is not null and locked_until <= now() then 1 else failed_logins + 1 end,
           locked_until = case
             when (case when locked_until is not null and locked_until <= now() then 1 else failed_logins + 1 end) >= $2
             then now() + ($3 || ' minutes')::interval
             else null end
         where id = $1
         returning failed_logins, locked_until`,
        [user.id, this.cfg.maxFailedLogins, String(this.cfg.lockMinutes)],
      );
      await this.audit.log({
        actorId: user.id,
        action: 'auth.login_failed',
        ip,
        meta: { reason: 'bad_password', failedLogins: updated[0].failed_logins, locked: !!updated[0].locked_until },
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    // Two-step sign-in: the password was right, so ask for the code. Nothing but a short-lived challenge is handed out.
    if ((await this.db.query('select 1 from user_mfa where user_id = $1 and enabled', [user.id])).rowCount) {
      await this.audit.log({ actorId: user.id, action: 'auth.mfa_challenge', ip });
      return { mfaRequired: true, mfaToken: await this.jwt.signAsync({ sub: user.id, typ: 'mfa' }, { expiresIn: 300 }) };
    }

    return this.db.tx(async (c) => {
      await c.query(
        'update users set failed_logins = 0, locked_until = null, last_login_at = now() where id = $1',
        [user.id],
      );
      await this.audit.log({ actorId: user.id, action: 'auth.login', ip }, c);
      return this.issueTokens(user, randomUUID(), c);
    }).then(async (t) => { await this.outbox.signInAlert(user.id).catch(() => undefined); return t; });
  }

  /** A session for an account that was already verified elsewhere (a sign-in provider). Staff are never signed in this way. */
  async startSession(userId: string, ip?: string, via = 'sso'): Promise<TokenResponse> {
    const { rows } = await this.db.query<UserRow>('select * from users where id = $1', [userId]);
    const user = rows[0];
    if (!user || user.status !== 'active') throw new UnauthorizedException('Invalid credentials');
    if (!['student', 'parent'].includes(user.role)) throw new UnauthorizedException('This account signs in with its password and a code');
    return this.db.tx(async (c) => {
      await c.query('update users set last_login_at = now() where id = $1', [user.id]);
      await this.audit.log({ actorId: user.id, action: 'auth.login', ip, meta: { via } }, c);
      return this.issueTokens(user, randomUUID(), c);
    });
  }

  async mfaLogin(mfaToken: string, code: string, ip?: string): Promise<TokenResponse> {
    let sub: string;
    try {
      const p = await this.jwt.verifyAsync<{ sub: string; typ: string }>(mfaToken);
      if (p.typ !== 'mfa') throw new Error('wrong token type');
      sub = p.sub;
    } catch {
      throw new UnauthorizedException('Invalid or expired code request. Sign in again.');
    }
    const { rows } = await this.db.query<UserRow>('select * from users where id = $1', [sub]);
    const user = rows[0];
    if (!user || user.status !== 'active' || !(await this.account.checkSecondStep(user.id, code))) {
      await this.audit.log({ actorId: user?.id, action: 'auth.mfa_failed', ip });
      throw new UnauthorizedException('That code is not right');
    }
    return this.db.tx(async (c) => {
      await c.query('update users set failed_logins = 0, locked_until = null, last_login_at = now() where id = $1', [user.id]);
      await this.audit.log({ actorId: user.id, action: 'auth.login', ip, meta: { mfa: true } }, c);
      return this.issueTokens(user, randomUUID(), c);
    }).then(async (t) => { await this.outbox.signInAlert(user.id).catch(() => undefined); return t; });
  }

  async refresh(refreshToken: string, ip?: string): Promise<TokenResponse> {
    const hash = sha256(refreshToken);

    // The family is revoked on reuse, so that has to commit even though the request fails.
    // Hence the result is returned from the transaction and the error thrown afterwards.
    const outcome = await this.db.tx(async (c) => {
      const { rows } = await c.query<{
        id: string;
        user_id: string;
        family_id: string;
        expires_at: Date;
        revoked_at: Date | null;
      }>('select * from refresh_tokens where token_hash = $1 for update', [hash]);
      const token = rows[0];
      if (!token) return { error: 'unknown' as const };

      if (token.revoked_at) {
        await c.query(
          'update refresh_tokens set revoked_at = now() where family_id = $1 and revoked_at is null',
          [token.family_id],
        );
        await this.audit.log(
          { actorId: token.user_id, action: 'auth.refresh_reuse_detected', ip, meta: { familyId: token.family_id } },
          c,
        );
        return { error: 'reused' as const };
      }
      if (token.expires_at.getTime() <= Date.now()) return { error: 'expired' as const };

      const { rows: users } = await c.query<UserRow>('select * from users where id = $1', [token.user_id]);
      const user = users[0];
      if (!user || user.status !== 'active') return { error: 'inactive' as const };

      const response = await this.issueTokens(user, token.family_id, c, token.id);
      return { response };
    });

    if ('error' in outcome) throw new UnauthorizedException('Invalid refresh token');
    return outcome.response;
  }

  async logout(refreshToken: string, ip?: string): Promise<void> {
    const { rows } = await this.db.query<{ user_id: string; family_id: string }>(
      'select user_id, family_id from refresh_tokens where token_hash = $1',
      [sha256(refreshToken)],
    );
    const token = rows[0];
    if (!token) return;
    await this.db.query(
      'update refresh_tokens set revoked_at = now() where family_id = $1 and revoked_at is null',
      [token.family_id],
    );
    await this.audit.log({ actorId: token.user_id, action: 'auth.logout', ip });
  }

  async me(userId: string) {
    const { rows } = await this.db.query(
      `select id, role, email, username, display_name as "displayName", age_band as "ageBand"
       from users where id = $1`,
      [userId],
    );
    if (!rows[0]) throw new UnauthorizedException();
    return rows[0];
  }

  private async issueTokens(
    user: Pick<UserRow, 'id' | 'role' | 'display_name'>,
    familyId: string,
    c: PoolClient,
    replacesTokenId?: string,
  ): Promise<TokenResponse> {
    const payload: AccessTokenPayload = { sub: user.id, role: user.role, typ: 'access' };
    const accessToken = await this.jwt.signAsync(payload);

    const refreshToken = randomBytes(48).toString('base64url');
    const { rows } = await c.query<{ id: string }>(
      `insert into refresh_tokens (user_id, family_id, token_hash, expires_at)
       values ($1, $2, $3, now() + ($4 || ' days')::interval) returning id`,
      [user.id, familyId, sha256(refreshToken), String(this.cfg.refreshTtlDays)],
    );
    if (replacesTokenId) {
      await c.query('update refresh_tokens set revoked_at = now(), replaced_by = $2 where id = $1', [
        replacesTokenId,
        rows[0].id,
      ]);
    }

    return {
      accessToken,
      refreshToken,
      expiresIn: this.cfg.accessTtlSeconds,
      user: { id: user.id, role: user.role, displayName: user.display_name },
    };
  }
}
