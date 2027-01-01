import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../connect/outbox.service';
import { DatabaseService, Queryable } from '../db/database.service';

export const approveSchoolSchema = z.object({ seatLimit: z.number().int().min(0).max(100000).nullable().default(null), note: z.string().trim().max(300).optional() }).strict();
export const suspendSchoolSchema = z.object({ reason: z.string().trim().min(3).max(300) }).strict();
export const seatsSchema = z.object({ seatLimit: z.number().int().min(0).max(100000).nullable() }).strict();

/** Pupils enrolled in the school's classes, each counted once. */
const SEATS = `(select count(distinct cs.student_id)::int from class_students cs join classes c on c.id = cs.class_id where c.school_id = s.id and not c.archived)`;

@Injectable()
export class SchoolApprovalService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, private readonly outbox: OutboxService) {}

  async list(status?: string) {
    const ok = ['pending', 'approved', 'suspended'];
    const where = status && ok.includes(status) ? 'where s.status = $1' : '';
    const rows = (await this.db.query(
      `select s.id, s.name, s.status, s.seat_limit as "seatLimit", s.status_note as "statusNote", s.created_at as "createdAt",
              ${SEATS} as "seatsUsed", (select count(*)::int from classes c where c.school_id = s.id and not c.archived) as classes,
              u.display_name as "ownerName", u.email as "ownerEmail"
         from schools s join users u on u.id = s.created_by ${where}
        order by case s.status when 'pending' then 0 when 'suspended' then 1 else 2 end, s.created_at desc limit 300`,
      where ? [status] : [])).rows;
    return rows;
  }

  async approve(adminId: string, id: string, seatLimit: number | null, note: string | undefined, ip?: string) {
    const s = await this.one(id);
    await this.db.tx(async (c) => {
      await c.query(`update schools set status = 'approved', verified = true, seat_limit = $2, status_note = $3, status_changed_at = now(), status_changed_by = $4 where id = $1`, [id, seatLimit, note ?? null, adminId]);
      await this.audit.log({ actorId: adminId, action: 'school.approved', entity: 'school', entityId: id, ip, meta: { seatLimit } }, c);
    });
    await this.outbox.enqueue(s.created_by, 'email', 'Your school is approved on desloop',
      `${s.name} is now approved. You can add pupils and classes${seatLimit == null ? '' : ` (up to ${seatLimit} pupils)`}. Welcome to desloop Academy.`, `school-ok:${id}`).catch(() => false);
    return this.view(id);
  }

  async suspend(adminId: string, id: string, reason: string, ip?: string) {
    const s = await this.one(id);
    await this.db.tx(async (c) => {
      await c.query(`update schools set status = 'suspended', verified = false, status_note = $2, status_changed_at = now(), status_changed_by = $3 where id = $1`, [id, reason, adminId]);
      await this.audit.log({ actorId: adminId, action: 'school.suspended', entity: 'school', entityId: id, ip, meta: { reason } }, c);
    });
    await this.outbox.enqueue(s.created_by, 'email', 'Your school account is paused', `${s.name} has been paused: ${reason}. Reply to this email to talk with us.`, `school-pause:${id}`).catch(() => false);
    return this.view(id);
  }

  async setSeats(adminId: string, id: string, seatLimit: number | null, ip?: string) {
    await this.one(id);
    await this.db.query('update schools set seat_limit = $2 where id = $1', [id, seatLimit]);
    await this.audit.log({ actorId: adminId, action: 'school.seats_set', entity: 'school', entityId: id, ip, meta: { seatLimit } });
    return this.view(id);
  }

  private async one(id: string) {
    const s = (await this.db.query<{ id: string; name: string; created_by: string }>('select id, name, created_by from schools where id = $1', [id])).rows[0];
    if (!s) throw new NotFoundException();
    return s;
  }
  private async view(id: string) { return (await this.list()).find((s: any) => s.id === id); }

  /**
   * Used when a school adds pupils. Throws if the school is not approved, or if adding `adding` pupils would pass its seat limit.
   * `pupils` is how many new people are not already counted (joining a class a pupil is already in adds none).
   */
  static async assertCanEnrol(q: Queryable, schoolId: string, adding: number) {
    const s = (await q.query<{ status: string; seat_limit: number | null; used: number }>(
      `select s.status, s.seat_limit, ${SEATS} as used from schools s where s.id = $1`, [schoolId])).rows[0];
    if (!s) throw new NotFoundException();
    if (s.status === 'pending') throw new ForbiddenException('This school is waiting for approval by desloop. You will get an email as soon as it is approved.');
    if (s.status === 'suspended') throw new ForbiddenException('This school account is paused. Please contact desloop.');
    if (s.seat_limit != null && s.used + adding > s.seat_limit) {
      throw new ConflictException(`This school has ${Math.max(0, s.seat_limit - s.used)} free seats of ${s.seat_limit}. Ask desloop to raise the limit to add more pupils.`);
    }
  }
}
