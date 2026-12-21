import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../common/password';
import { DatabaseService } from '../db/database.service';
import { CreateChildDto } from './children.schemas';

@Injectable()
export class ChildrenService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async create(parentId: string, dto: CreateChildDto, ip?: string) {
    const passwordHash = await hashPassword(dto.password);
    return this.db.tx(async (c) => {
      let child: { id: string };
      try {
        const res = await c.query<{ id: string }>(
          `insert into users (role, username, password_hash, display_name, age_band, created_by)
           values ('student', $1, $2, $3, $4, $5) returning id`,
          [dto.username, passwordHash, dto.displayName, dto.ageBand, parentId],
        );
        child = res.rows[0];
      } catch (err) {
        if ((err as { code?: string }).code === '23505') {
          throw new ConflictException('That username is already taken');
        }
        throw err;
      }
      await c.query('insert into parent_students (parent_id, student_id) values ($1, $2)', [parentId, child.id]);
      await this.audit.log(
        { actorId: parentId, action: 'child.created', entity: 'user', entityId: child.id, ip, meta: { ageBand: dto.ageBand } },
        c,
      );
      return { id: child.id, displayName: dto.displayName, username: dto.username, ageBand: dto.ageBand };
    });
  }

  async list(parentId: string) {
    const { rows } = await this.db.query(
      `select u.id, u.display_name as "displayName", u.username, u.age_band as "ageBand",
              u.last_login_at as "lastLoginAt"
       from parent_students ps join users u on u.id = ps.student_id
       where ps.parent_id = $1 order by u.created_at`,
      [parentId],
    );
    return rows;
  }

  async resetPassword(parentId: string, childId: string, password: string, ip?: string) {
    const passwordHash = await hashPassword(password);
    await this.db.tx(async (c) => {
      const link = await c.query('select 1 from parent_students where parent_id = $1 and student_id = $2', [
        parentId,
        childId,
      ]);
      // Same answer whether the child does not exist or belongs to someone else.
      if (!link.rowCount) throw new NotFoundException();

      await c.query(
        'update users set password_hash = $2, failed_logins = 0, locked_until = null where id = $1',
        [childId, passwordHash],
      );
      // Sign the child out everywhere.
      await c.query('update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [childId]);
      await this.audit.log(
        { actorId: parentId, action: 'child.password_reset', entity: 'user', entityId: childId, ip },
        c,
      );
    });
  }
}
