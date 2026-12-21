import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { Role } from '../auth/auth.types';
import { DatabaseService } from '../db/database.service';
import { findModule, MODULES, ModuleDef } from './registry';

const REFRESH_MS = 15_000;

@Injectable()
export class ModulesService {
  private readonly log = new Logger(ModulesService.name);
  private overrides = new Map<string, boolean>();
  private loadedAt = 0;

  constructor(private readonly db: DatabaseService, private readonly audit: AuditService) {}

  /** Effective state. Unbuilt modules are never on; core modules are always on; built ones are on unless an admin switched them off. */
  private effective(m: ModuleDef): boolean {
    if (!m.built) return false;
    if (m.core) return true;
    return this.overrides.get(m.key) ?? !m.offByDefault;
  }

  async reload(): Promise<void> {
    const { rows } = await this.db.query<{ key: string; enabled: boolean }>('select key, enabled from module_settings');
    this.overrides = new Map(rows.map((r) => [r.key, r.enabled]));
    this.loadedAt = Date.now();
  }

  private async fresh() {
    if (Date.now() - this.loadedAt < REFRESH_MS) return;
    this.loadedAt = Date.now();
    await this.reload().catch((e) => this.log.warn(`Module settings not reloaded: ${(e as Error).message}`));
  }

  async isEnabled(key: string): Promise<boolean> {
    await this.fresh();
    const m = findModule(key);
    return !!m && this.effective(m);
  }

  /** What a signed-in user may see in the app. */
  async visibleTo(role: Role) {
    await this.fresh();
    return MODULES.filter((m) => this.effective(m) && (role === 'platform_admin' || m.audience.includes(role)))
      .map(({ key, name, group, description }) => ({ key, name, group, description }));
  }

  async all() {
    await this.fresh();
    return MODULES.map((m) => ({ ...m, enabled: this.effective(m) }));
  }

  async set(adminId: string, key: string, enabled: boolean, ip?: string) {
    const m = findModule(key);
    if (!m) throw new NotFoundException('No such module');
    if (!m.built) throw new ConflictException(`${m.name} is not built yet, so it cannot be switched on`);
    if (m.core) throw new ConflictException(`${m.name} is always on`);
    await this.db.query(
      `insert into module_settings (key, enabled, updated_by) values ($1, $2, $3)
       on conflict (key) do update set enabled = $2, updated_by = $3, updated_at = now()`,
      [key, enabled, adminId],
    );
    await this.audit.log({ actorId: adminId, action: enabled ? 'module.enable' : 'module.disable', entity: 'module', ip, meta: { key } });
    await this.reload();
    return (await this.all()).find((x) => x.key === key)!;
  }
}
