import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { AccountService } from '../account/account.service';
import { AuditService } from '../audit/audit.service';
import { verifyPassword } from '../common/password';
import { OutboxService } from '../connect/outbox.service';
import { DatabaseService } from '../db/database.service';
import { person } from '../grow/common';

export const requestDeletionSchema = z.object({ password: z.string().min(1).max(200), reason: z.string().trim().max(500).optional() }).strict();
export const approveDeletionSchema = z.object({ graceDays: z.number().int().min(0).max(30).default(7), note: z.string().trim().max(500).optional() }).strict();
export const rejectDeletionSchema = z.object({ note: z.string().trim().min(3).max(500) }).strict();

interface Row { id: string; user_id: string; status: string; reason: string | null; requested_at: Date; decided_at: Date | null; decision_note: string | null; scheduled_for: Date | null; completed_at: Date | null }

@Injectable()
export class DeletionService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(DeletionService.name);
  private timer?: NodeJS.Timeout;
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, private readonly account: AccountService, private readonly outbox: OutboxService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { void this.processDue().catch((e) => this.log.warn(`Deletion run failed: ${(e as Error).message}`)); }, 10 * 60_000);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  // ---------- the person asking ----------

  async mine(userId: string) {
    const r = (await this.db.query<Row>('select * from deletion_requests where user_id = $1 order by requested_at desc limit 1', [userId])).rows[0];
    return r ? this.shape(r) : null;
  }

  async request(userId: string, password: string, reason: string | undefined, ip?: string) {
    const u = (await this.db.query<{ password_hash: string; role: string }>('select password_hash, role from users where id = $1 and deleted_at is null', [userId])).rows[0];
    if (!u || !(await verifyPassword(password, u.password_hash))) throw new UnauthorizedException('Wrong password');
    if (u.role === 'platform_admin') throw new ForbiddenException('Admin accounts are removed by another admin');
    if (u.role === 'student' && (await person(this.db, userId)).band !== 'adult') throw new ForbiddenException('A parent asks for a child\'s account to be deleted');
    if (u.role === 'parent') {
      const kids = await this.db.query('select 1 from parent_students where parent_id = $1', [userId]);
      if (kids.rowCount) throw new ConflictException("Delete your children's accounts first, so no child is left without a guardian");
    }
    try {
      const r = (await this.db.query<Row>('insert into deletion_requests (user_id, reason) values ($1, $2) returning *', [userId, reason ?? null])).rows[0];
      await this.audit.log({ actorId: userId, action: 'deletion.requested', entity: 'deletion_request', entityId: r.id, ip });
      return this.shape(r);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ConflictException('You already have a deletion request waiting');
      throw e;
    }
  }

  async cancel(userId: string, ip?: string) {
    const r = (await this.db.query<Row>(`update deletion_requests set status = 'cancelled', decided_at = now() where user_id = $1 and status in ('pending','approved') returning *`, [userId])).rows[0];
    if (!r) throw new NotFoundException('You have no deletion request to cancel');
    await this.audit.log({ actorId: userId, action: 'deletion.cancelled', entity: 'deletion_request', entityId: r.id, ip });
    return this.shape(r);
  }

  // ---------- the admin queue ----------

  async queue(status?: string) {
    const ok = ['pending', 'approved', 'rejected', 'cancelled', 'completed'];
    const where = status && ok.includes(status) ? 'where d.status = $1' : `where d.status in ('pending','approved')`;
    const rows = (await this.db.query(
      `select d.*, u.display_name as name, u.email, u.role from deletion_requests d join users u on u.id = d.user_id ${where}
        order by case d.status when 'pending' then 0 when 'approved' then 1 else 2 end, d.requested_at desc limit 200`,
      where.includes('$1') ? [status] : [])).rows;
    return rows.map((r: any) => ({ ...this.shape(r), person: { name: r.name, email: r.email, role: r.role } }));
  }

  async approve(adminId: string, id: string, graceDays: number, note: string | undefined, ip?: string) {
    const r = await this.open(id, 'pending');
    if (r.user_id === adminId) throw new ForbiddenException('Another admin decides on your own request');
    const t = (await this.db.query<{ role: string }>('select role from users where id = $1', [r.user_id])).rows[0];
    if (t?.role === 'platform_admin') throw new ConflictException('Admin accounts cannot be erased from the queue');
    const kids = t?.role === 'parent' ? await this.db.query('select 1 from parent_students where parent_id = $1', [r.user_id]) : null;
    if (kids?.rowCount) throw new ConflictException('This parent still has children on their account. Reject the request and ask them to remove the children first.');
    const when = new Date(Date.now() + graceDays * 86_400_000);
    await this.db.query(`update deletion_requests set status = 'approved', decided_by = $2, decided_at = now(), decision_note = $3, scheduled_for = $4 where id = $1`, [id, adminId, note ?? null, when]);
    await this.audit.log({ actorId: adminId, action: 'deletion.approved', entity: 'deletion_request', entityId: id, ip, meta: { graceDays } });
    if (graceDays > 0) {
      await this.outbox.enqueue(r.user_id, 'email', 'Your desloop account will be deleted',
        `We have approved your request. Your account and learning records will be erased on ${when.toUTCString().slice(0, 16)}. If you changed your mind, sign in and cancel the request in Settings before then.`, `delete:${id}`).catch(() => false);
    }
    if (graceDays === 0) await this.complete(id, adminId, ip);
    return this.get(id);
  }

  async reject(adminId: string, id: string, note: string, ip?: string) {
    const r = await this.open(id, 'pending');
    await this.db.query(`update deletion_requests set status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3 where id = $1`, [id, adminId, note]);
    await this.audit.log({ actorId: adminId, action: 'deletion.rejected', entity: 'deletion_request', entityId: id, ip });
    await this.outbox.enqueue(r.user_id, 'email', 'About your deletion request', `We could not delete your account yet: ${note}. Reply to this email or contact us if you want to talk about it.`, `delete-no:${id}`).catch(() => false);
    return this.get(id);
  }

  /** Carries out approved requests whose waiting time is over. Safe to run again: each is erased once. */
  async processDue(): Promise<number> {
    const due = (await this.db.query<{ id: string }>(`select id from deletion_requests where status = 'approved' and scheduled_for <= now() order by scheduled_for limit 50`)).rows;
    let n = 0;
    for (const d of due) { try { await this.complete(d.id, null); n++; } catch (e) { this.log.warn(`Could not erase request ${d.id}: ${(e as Error).message}`); } }
    return n;
  }

  private async complete(id: string, actorId: string | null, ip?: string) {
    await this.db.tx(async (c) => {
      const r = (await c.query<Row>(`select * from deletion_requests where id = $1 and status = 'approved' for update`, [id])).rows[0];
      if (!r) return;
      await this.account.anonymise(c, r.user_id);
      await c.query(`update deletion_requests set status = 'completed', completed_at = now(), reason = null where id = $1`, [id]);
      await this.audit.log({ actorId, action: 'deletion.completed', entity: 'deletion_request', entityId: id, ip, meta: { userId: r.user_id } }, c);
    });
  }

  private async open(id: string, status: string): Promise<Row> {
    const r = (await this.db.query<Row>('select * from deletion_requests where id = $1', [id])).rows[0];
    if (!r) throw new NotFoundException();
    if (r.status !== status) throw new ConflictException(`This request is already ${r.status}`);
    return r;
  }
  private async get(id: string) { return this.shape((await this.db.query<Row>('select * from deletion_requests where id = $1', [id])).rows[0]); }
  private shape(r: Row) {
    return { id: r.id, status: r.status, reason: r.reason, requestedAt: r.requested_at, decidedAt: r.decided_at, decisionNote: r.decision_note, scheduledFor: r.scheduled_for, completedAt: r.completed_at };
  }
}
