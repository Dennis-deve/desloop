import { Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../db/database.service';

export const KINDS = ['learner', 'parent', 'school', 'teacher', 'team', 'investor', 'ambassador'] as const;
export const STATUSES = ['new', 'contacted', 'interview', 'accepted', 'invited', 'declined', 'archived'] as const;
const text = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

/** What a visitor sends. `details` is a short, fixed list of answers for team and investor enquiries; nothing else is kept. */
export const joinSchema = z.object({
  kind: z.enum(KINDS),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  phone: text(30), country: text(80), city: text(80), organisation: text(160), message: text(1500), source: text(80),
  consent: z.literal(true, { errorMap: () => ({ message: 'Please tick the box so we may contact you' }) }),
  details: z.object({
    role: text(80), skills: text(400), hoursPerWeek: z.coerce.number().int().min(0).max(80).optional(), link: text(300), experience: text(600),
    cheque: text(60), howHeard: text(120), children: z.coerce.number().int().min(0).max(30).optional(), ageBands: text(60),
  }).strict().default({}),
  website: text(200), // a hidden field that real people leave empty; robots fill it
}).strict();
export type Join = z.infer<typeof joinSchema>;

export const updateSchema = z.object({ status: z.enum(STATUSES).optional(), notes: z.string().trim().max(4000).optional() }).strict()
  .refine((v) => v.status !== undefined || v.notes !== undefined, 'Nothing to change');

/** Spreadsheet programs run text that starts with = + - @ as a formula. Put a quote in front so exported text stays text. */
export const csvCell = (v: unknown): string => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

interface Row { id: string; kind: string; name: string; email: string; phone: string | null; country: string | null; city: string | null; organisation: string | null; message: string | null; details: Record<string, unknown>; source: string | null; status: string; notes: string | null; created_at: Date; updated_at: Date }

@Injectable()
export class WaitlistService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService) {}

  /** Adds a person. The same email and kind twice just refreshes their answers, so nobody can use this form to find out who has signed up. */
  async join(d: Join, ip: string) {
    if (d.website) return { ok: true }; // a robot: say yes, keep nothing
    await this.db.query(
      `insert into waitlist (kind, name, email, phone, country, city, organisation, message, details, source)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       on conflict (lower(email), kind) do update set name = excluded.name, phone = excluded.phone, country = excluded.country, city = excluded.city,
         organisation = excluded.organisation, message = excluded.message, details = excluded.details, updated_at = now()`,
      [d.kind, d.name, d.email, d.phone ?? null, d.country ?? null, d.city ?? null, d.organisation ?? null, d.message ?? null, JSON.stringify(d.details), d.source ?? null],
    );
    await this.audit.log({ action: 'waitlist.join', entity: 'waitlist', ip, meta: { kind: d.kind } });
    return { ok: true };
  }

  /** A public headline number. People who asked to join the team or invest are not counted. */
  async publicCount() {
    const r = await this.db.query<{ n: number }>(`select count(*)::int n from waitlist where kind in ('learner','parent','school','teacher')`);
    return { count: r.rows[0].n };
  }

  async list(q: { kind?: string; status?: string; search?: string }) {
    const where: string[] = []; const args: unknown[] = [];
    if (q.kind) { args.push(q.kind); where.push(`kind = $${args.length}`); }
    if (q.status) { args.push(q.status); where.push(`status = $${args.length}`); }
    if (q.search) { args.push(`%${q.search.replace(/[%_\\]/g, '\\$&')}%`); where.push(`(name ilike $${args.length} or email ilike $${args.length} or coalesce(organisation,'') ilike $${args.length})`); }
    const rows = (await this.db.query<Row>(`select * from waitlist ${where.length ? 'where ' + where.join(' and ') : ''} order by created_at desc limit 1000`, args)).rows;
    const counts = (await this.db.query<{ kind: string; status: string; n: number }>(`select kind, status, count(*)::int n from waitlist group by kind, status`)).rows;
    const byKind: Record<string, number> = {}; const byStatus: Record<string, number> = {};
    for (const c of counts) { byKind[c.kind] = (byKind[c.kind] ?? 0) + c.n; byStatus[c.status] = (byStatus[c.status] ?? 0) + c.n; }
    return { people: rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, email: r.email, phone: r.phone, country: r.country, city: r.city, organisation: r.organisation, message: r.message, details: r.details, source: r.source, status: r.status, notes: r.notes, createdAt: r.created_at, updatedAt: r.updated_at })), byKind, byStatus, total: counts.reduce((n, c) => n + c.n, 0) };
  }

  async update(id: string, d: z.infer<typeof updateSchema>, actorId: string, ip: string) {
    const r = await this.db.query(`update waitlist set status = coalesce($2, status), notes = coalesce($3, notes), updated_by = $4, updated_at = now() where id = $1 returning id`, [id, d.status ?? null, d.notes ?? null, actorId]);
    if (!r.rows.length) throw new NotFoundException('Not found');
    await this.audit.log({ actorId, action: 'waitlist.update', entity: 'waitlist', entityId: id, ip, meta: { status: d.status ?? null } });
    return { ok: true };
  }

  async csv(kind?: string) {
    const { people } = await this.list({ kind });
    const head = ['kind', 'status', 'name', 'email', 'phone', 'country', 'city', 'organisation', 'message', 'details', 'notes', 'signed_up'];
    const lines = [head.join(',')];
    for (const p of people) lines.push([p.kind, p.status, p.name, p.email, p.phone, p.country, p.city, p.organisation, p.message, JSON.stringify(p.details), p.notes, new Date(p.createdAt).toISOString()].map(csvCell).join(','));
    return lines.join('\r\n');
  }
}
