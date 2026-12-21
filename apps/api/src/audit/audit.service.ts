import { Injectable } from '@nestjs/common';
import { DatabaseService, Queryable } from '../db/database.service';

export interface AuditEntry {
  actorId?: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  ip?: string;
  meta?: Record<string, unknown>;
}

/**
 * Writes to the append-only audit_log table. Pass a transaction client to make the audit row
 * commit or roll back together with the change it describes. Failures propagate on purpose:
 * an action that cannot be audited should not succeed.
 */
@Injectable()
export class AuditService {
  constructor(private readonly db: DatabaseService) {}

  async log(entry: AuditEntry, q: Queryable = this.db): Promise<void> {
    await q.query(
      `insert into audit_log (actor_id, action, entity, entity_id, ip, meta)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        entry.actorId ?? null,
        entry.action,
        entry.entity ?? null,
        entry.entityId ?? null,
        entry.ip ?? null,
        JSON.stringify(entry.meta ?? {}),
      ],
    );
  }
}
