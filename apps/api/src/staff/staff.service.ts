import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { person } from '../grow/common';

export type StaffRole = 'moderator' | 'safeguarding_lead';

/**
 * Named people with a duty of care. The platform admin counts as both roles.
 * Staff are adults: a child's account can never be given a staff role.
 */
@Injectable()
export class StaffService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  async rolesOf(userId: string): Promise<StaffRole[]> {
    const u = await this.db.query<{ role: string }>('select role from users where id = $1 and status = $2', [userId, 'active']);
    if (!u.rows[0]) return [];
    if (u.rows[0].role === 'platform_admin') return ['moderator', 'safeguarding_lead'];
    const { rows } = await this.db.query<{ role: StaffRole }>('select role from staff_roles where user_id = $1', [userId]);
    return rows.map((r) => r.role);
  }

  /** The lead can do everything a moderator can. */
  async can(userId: string, need: StaffRole): Promise<boolean> {
    const roles = await this.rolesOf(userId);
    if (!(need === 'moderator' ? roles.length > 0 : roles.includes('safeguarding_lead'))) return false;
    if (this.cfg.staffRequireMfa) {
      const { rows } = await this.db.query('select 1 from user_mfa where user_id = $1 and enabled', [userId]);
      if (!rows.length) return false;
    }
    return true;
  }

  async assert(userId: string, need: StaffRole) {
    if (!(await this.can(userId, need))) throw new ForbiddenException(this.cfg.staffRequireMfa ? 'Staff tools need an appointed role and two-step sign-in' : 'Staff only');
  }

  async me(userId: string) {
    const roles = await this.rolesOf(userId);
    const mfa = (await this.db.query('select 1 from user_mfa where user_id = $1 and enabled', [userId])).rowCount! > 0;
    return { roles, mfaEnabled: mfa, mfaRequired: this.cfg.staffRequireMfa, active: roles.length > 0 && (!this.cfg.staffRequireMfa || mfa) };
  }

  // ---- Platform admin appoints and removes ----
  async list() {
    const { rows } = await this.db.query(
      `select s.user_id as "userId", s.role, u.display_name as name, u.email, s.created_at as "appointedAt",
              exists (select 1 from user_mfa m where m.user_id = s.user_id and m.enabled) as "mfaEnabled"
         from staff_roles s join users u on u.id = s.user_id order by s.role, u.display_name`);
    return { staff: rows };
  }

  async appoint(adminId: string, email: string, role: StaffRole) {
    const { rows } = await this.db.query<{ id: string }>(`select id from users where email = $1 and status = 'active'`, [email.toLowerCase()]);
    if (!rows[0]) throw new NotFoundException('No active account with that email. They need to register first.');
    const p = await person(this.db, rows[0].id);
    if (p.band !== 'adult') throw new BadRequestException('Staff must be adults (18 or older)');
    await this.db.query('insert into staff_roles (user_id, role, appointed_by) values ($1, $2, $3) on conflict do nothing', [p.id, role, adminId]);
    await this.audit.log({ actorId: adminId, action: 'staff.appointed', entity: 'user', entityId: p.id, meta: { role } });
    return { userId: p.id, role };
  }

  async remove(adminId: string, userId: string, role: StaffRole) {
    const r = await this.db.query('delete from staff_roles where user_id = $1 and role = $2', [userId, role]);
    if (!r.rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: adminId, action: 'staff.removed', entity: 'user', entityId: userId, meta: { role } });
    return { removed: true };
  }
}
