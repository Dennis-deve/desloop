import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { decrypt, encrypt, newTotpSecret, sha256, verifyTotp } from '../common/crypto';
import { hashPassword, verifyPassword } from '../common/password';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService, Queryable } from '../db/database.service';
import { person } from '../grow/common';

export interface PayeeInput {
  legalName: string; country: string; residency: 'resident' | 'non_resident';
  taxId?: string; noTaxIdReason?: string;
  method: 'mobile_money' | 'bank' | 'paystack'; provider?: string; account?: string;
}

const last4 = (s: string) => s.replace(/\s/g, '').slice(-4);

@Injectable()
export class AccountService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  // ---------------- Two-step sign-in ----------------
  private async adultOnly(userId: string) {
    const p = await person(this.db, userId);
    if (p.band !== 'adult') throw new ForbiddenException('Two-step sign-in is for adult accounts');
    return p;
  }

  async mfaStatus(userId: string) {
    const r = (await this.db.query('select enabled from user_mfa where user_id = $1', [userId])).rows[0];
    return { enabled: !!r?.enabled, pending: !!r && !r.enabled };
  }

  async mfaSetup(userId: string) {
    const p = await this.adultOnly(userId);
    if ((await this.mfaStatus(userId)).enabled) throw new ConflictException('Two-step sign-in is already on');
    const secret = newTotpSecret();
    await this.db.query(
      `insert into user_mfa (user_id, secret_enc) values ($1, $2) on conflict (user_id) do update set secret_enc = excluded.secret_enc, enabled = false`,
      [userId, encrypt(secret, this.cfg.dataEncryptionKey)]);
    const label = encodeURIComponent(`desloop:${p.email ?? p.name}`);
    return { secret, otpauthUrl: `otpauth://totp/${label}?secret=${secret}&issuer=desloop&digits=6&period=30` };
  }

  async mfaEnable(userId: string, code: string) {
    const row = (await this.db.query<{ secret_enc: string; enabled: boolean }>('select secret_enc, enabled from user_mfa where user_id = $1', [userId])).rows[0];
    if (!row || row.enabled) throw new BadRequestException('Start the setup first');
    if (!verifyTotp(decrypt(row.secret_enc, this.cfg.dataEncryptionKey), code)) throw new BadRequestException('That code is not right. Check the time on your phone and try again.');
    const codes = Array.from({ length: 8 }, () => randomBytes(5).toString('hex'));
    await this.db.query('update user_mfa set enabled = true, enabled_at = now(), recovery_hashes = $2 where user_id = $1', [userId, JSON.stringify(codes.map(sha256))]);
    await this.audit.log({ actorId: userId, action: 'auth.mfa_enabled' });
    return { enabled: true, recoveryCodes: codes }; // shown once
  }

  async mfaDisable(userId: string, password: string, code: string) {
    const u = (await this.db.query<{ password_hash: string }>('select password_hash from users where id = $1', [userId])).rows[0];
    if (!u || !(await verifyPassword(password, u.password_hash))) throw new UnauthorizedException('Wrong password');
    if (!(await this.checkSecondStep(userId, code))) throw new BadRequestException('That code is not right');
    await this.db.query('delete from user_mfa where user_id = $1', [userId]);
    await this.audit.log({ actorId: userId, action: 'auth.mfa_disabled' });
    return { enabled: false };
  }

  /** A code from the app, or one of the recovery codes (each works once). */
  async checkSecondStep(userId: string, code: string): Promise<boolean> {
    const row = (await this.db.query<{ secret_enc: string; recovery_hashes: string[] }>('select secret_enc, recovery_hashes from user_mfa where user_id = $1 and enabled', [userId])).rows[0];
    if (!row) return false;
    const c = code.trim().toLowerCase();
    if (/^\d{6}$/.test(c)) return verifyTotp(decrypt(row.secret_enc, this.cfg.dataEncryptionKey), c);
    const h = sha256(c);
    if (!row.recovery_hashes.includes(h)) return false;
    await this.db.query('update user_mfa set recovery_hashes = $2 where user_id = $1', [userId, JSON.stringify(row.recovery_hashes.filter((x) => x !== h))]);
    await this.audit.log({ actorId: userId, action: 'auth.mfa_recovery_used' });
    return true;
  }

  // ---------------- Payout and tax details ----------------
  /** Collected once, when a person first wants to be paid. Numbers are encrypted; screens show the last four only. */
  async savePayee(userId: string, d: PayeeInput) {
    const p = await person(this.db, userId);
    if (p.band !== 'adult') throw new ForbiddenException('Payout details are for adults');
    if (d.method !== 'paystack' && (!d.provider || !d.account)) throw new BadRequestException('Add the mobile money or bank details');
    if (!d.taxId && !d.noTaxIdReason) throw new BadRequestException('Give your tax ID, or say why you do not have one');
    const k = this.cfg.dataEncryptionKey;
    await this.db.query(
      `insert into payee_profiles (user_id, legal_name, country, residency, tax_id_enc, tax_id_last4, no_tax_id_reason, method, provider, account_enc, account_last4)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       on conflict (user_id) do update set legal_name = excluded.legal_name, country = excluded.country, residency = excluded.residency,
         tax_id_enc = excluded.tax_id_enc, tax_id_last4 = excluded.tax_id_last4, no_tax_id_reason = excluded.no_tax_id_reason,
         method = excluded.method, provider = excluded.provider, account_enc = excluded.account_enc, account_last4 = excluded.account_last4,
         declared_at = now(), updated_at = now()`,
      [userId, d.legalName, d.country.toUpperCase(), d.residency, d.taxId ? encrypt(d.taxId, k) : null, d.taxId ? last4(d.taxId) : null, d.taxId ? null : d.noTaxIdReason ?? null,
       d.method, d.method === 'paystack' ? null : d.provider, d.method === 'paystack' ? null : encrypt(d.account!, k), d.method === 'paystack' ? null : last4(d.account!)]);
    await this.audit.log({ actorId: userId, action: 'payee.saved', entity: 'user', entityId: userId, meta: { method: d.method, residency: d.residency } });
    return this.payee(userId);
  }

  async payee(userId: string) {
    const r = (await this.db.query(
      `select legal_name as "legalName", country, residency, tax_id_last4 as "taxIdLast4", no_tax_id_reason as "noTaxIdReason", method, provider, account_last4 as "accountLast4", declared_at as "declaredAt" from payee_profiles where user_id = $1`, [userId])).rows[0];
    return r ? { complete: true, ...r } : { complete: false };
  }

  /** Staff-only, and recorded each time: the full details, shown only at the moment someone is paid. */
  async revealPayee(adminId: string, userId: string, ip?: string) {
    const r = (await this.db.query<any>('select * from payee_profiles where user_id = $1', [userId])).rows[0];
    if (!r) throw new NotFoundException('This person has not given payout details');
    const k = this.cfg.dataEncryptionKey;
    await this.audit.log({ actorId: adminId, action: 'payee.revealed', entity: 'user', entityId: userId, ip });
    return { legalName: r.legal_name, country: r.country, residency: r.residency, taxId: r.tax_id_enc ? decrypt(r.tax_id_enc, k) : null, noTaxIdReason: r.no_tax_id_reason,
      method: r.method, provider: r.provider, account: r.account_enc ? decrypt(r.account_enc, k) : null };
  }

  async hasPayee(q: Queryable, userId: string) {
    return (await q.query('select 1 from payee_profiles where user_id = $1', [userId])).rowCount! > 0;
  }

  // ---------------- Your data ----------------
  async export(userId: string) {
    const q = async (sql: string, params: unknown[] = [userId]) => (await this.db.query(sql, params)).rows;
    const me = (await q(`select id, role, email, username, display_name as "displayName", age_band as "ageBand", created_at as "createdAt" from users where id = $1`))[0];
    const out: Record<string, unknown> = {
      exportedAt: new Date().toISOString(), account: me,
      lessonProgress: await q('select lesson_id as "lessonId", furthest_step as "furthestStep", completed, updated_at as "updatedAt" from lesson_progress where student_id = $1 and not deleted'),
      quizAttempts: await q('select * from quiz_attempts where student_id = $1 and not deleted'),
      projects: await q('select id, name, files, updated_at as "updatedAt" from projects where student_id = $1 and not deleted and conflict_of is null'),
      communityPosts: await q('select community, body, status, created_at as "createdAt" from social_posts where author_id = $1'),
      certificates: await q('select track, code, issued_at as "issuedAt" from certificates where student_id = $1'),
      notifications: await q('select kind, title, body, created_at as "createdAt" from notifications where user_id = $1'),
      payee: await this.payee(userId),
      payments: await q(`select plan_id as "planId", amount_minor as "amountMinor", currency, status, created_at as "createdAt" from payments where parent_id = $1`),
      children: await q(`select u.display_name as "displayName", u.username, u.age_band as "ageBand" from parent_students ps join users u on u.id = ps.student_id where ps.parent_id = $1`),
    };
    await this.audit.log({ actorId: userId, action: 'account.exported' });
    return out;
  }

  /**
   * Deletes the person and keeps only what the law asks us to keep: payments and referral money records and the audit log,
   * which no longer point at a name. A parent must remove their children first, so no child is left without a guardian.
   */
  async anonymise(c: Queryable, userId: string) {
    const id = userId;
    const dead = `deleted-${id}`;
    const junk = await hashPassword(randomBytes(24).toString('hex'));
    await c.query(`update users set email = null, username = $2, display_name = 'Deleted account', password_hash = $3,
                    status = 'disabled', deleted_at = now(), referred_by = null where id = $1 and role <> 'platform_admin'`, [id, dead.toLowerCase(), junk]);
    await c.query('update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [id]);
    // Contact details: the phone number, any pending code, and every message still waiting to be sent.
    await c.query(`update users set phone = null, phone_verified_at = null where id = $1 and role <> 'platform_admin'`, [id]);
    await c.query('delete from phone_codes where user_id = $1', [id]);
    await c.query(`update notify_prefs set phone = null, marketing_email = false, email = false, sms = false where user_id = $1`, [id]);
    await c.query(`delete from outbox where user_id = $1 and sent_at is null`, [id]);
    await c.query(`update social_posts set body = '[deleted]', status = 'removed' where author_id = $1`, [id]);
    await c.query(`update lesson_progress set deleted = true where student_id = $1`, [id]);
    await c.query(`update quiz_attempts set deleted = true, answers = '[]'::jsonb where student_id = $1`, [id]);
    await c.query(`update projects set deleted = true, files = '{}'::jsonb, name = 'deleted' where student_id = $1`, [id]);
    await c.query(`update exam_entries set picked = null where student_id = $1`, [id]);
    await c.query(`update market_sellers set payout_label = null, subaccount_code = null where user_id = $1`, [id]);
    for (const t of ['user_mfa', 'payee_profiles', 'talent_profiles', 'notifications', 'showcase_projects', 'project_shares', 'social_consent', 'club_members', 'staff_roles', 'referral_codes', 'class_students', 'parent_students']) {
      const col = t === 'social_consent' ? 'student_id' : t === 'class_students' ? 'student_id' : 'user_id';
      if (t === 'parent_students') { await c.query('delete from parent_students where student_id = $1', [id]); continue; }
      await c.query(`delete from ${t} where ${col} = $1`, [id]);
    }
    await c.query('delete from venture_profiles where founder_id = $1', [id]);
    await c.query('delete from venture_intros where founder_id = $1 or mentor_id = $1', [id]);
    await c.query('delete from investor_intros where founder_id = $1 or investor_id = $1', [id]);
    for (const t of ['venture_mentors', 'investor_profiles', 'recruiters', 'club_leaders', 'club_leads']) await c.query(`delete from ${t} where user_id = $1`, [id]);
  }

  async deleteMe(userId: string, password: string, ip?: string) {
    const u = (await this.db.query<{ password_hash: string; role: string }>('select password_hash, role from users where id = $1', [userId])).rows[0];
    if (!u || !(await verifyPassword(password, u.password_hash))) throw new UnauthorizedException('Wrong password');
    if (u.role === 'platform_admin') throw new ForbiddenException('Admin accounts are removed by another admin');
    if (u.role === 'parent') {
      const kids = await this.db.query('select 1 from parent_students where parent_id = $1', [userId]);
      if (kids.rowCount) throw new ConflictException('Delete your children\'s accounts first, so no child is left without a guardian');
    }
    if (u.role === 'student') {
      const p = await person(this.db, userId);
      if (p.band !== 'adult') throw new ForbiddenException('A parent deletes a child\'s account');
    }
    await this.db.tx(async (c) => { await this.anonymise(c, userId); await this.audit.log({ actorId: userId, action: 'account.deleted', entity: 'user', entityId: userId, ip }, c); });
    return { deleted: true };
  }

  async deleteChild(parentId: string, childId: string, ip?: string) {
    const link = await this.db.query('select 1 from parent_students where parent_id = $1 and student_id = $2', [parentId, childId]);
    if (!link.rowCount) throw new NotFoundException();
    await this.db.tx(async (c) => { await this.anonymise(c, childId); await this.audit.log({ actorId: parentId, action: 'child.deleted', entity: 'user', entityId: childId, ip }, c); });
    return { deleted: true };
  }
}
